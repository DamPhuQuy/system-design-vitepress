#pragma once

#include "http_loopback.hpp"
#include "json.hpp"
#include "sqlite_db.hpp"

#include <openssl/rand.h>
#include <algorithm>
#include <cctype>
#include <functional>
#include <iomanip>
#include <map>
#include <memory>
#include <sstream>
#include <string>

namespace field {

inline void create_db(const std::string& path, int64_t start) {
    auto db = lab::SqliteDb::open(path);
    db.exec_script(
        "CREATE TABLE schedule(site TEXT, slot INTEGER, due INTEGER, PRIMARY KEY(site,slot));"
        "CREATE TABLE observation(site TEXT, slot INTEGER, flag INTEGER NOT NULL, "
        "    revision TEXT NOT NULL, visible INTEGER NOT NULL, "
        "    PRIMARY KEY(site,slot), FOREIGN KEY(site,slot) REFERENCES schedule);"
        "CREATE TABLE policy(site TEXT PRIMARY KEY, enabled INTEGER NOT NULL);");
    db.exec("BEGIN");
    for (const std::string& s : {"A", "B"}) {
        for (int64_t i = 0; i < 100; ++i) {
            db.exec("INSERT INTO schedule VALUES(?,?,?)", {s, i, start + i * 120});
        }
    }
    db.exec("INSERT INTO policy VALUES('A',1),('B',1)");
    db.exec("COMMIT");
}

inline std::pair<int, std::string> accept(const std::string& db_path, const std::string& site,
                                          const lab::JsonVal& payload, const std::function<int64_t()>& clock) {
    if (!payload.is_object()) return {400, "schema"};
    const auto& obj = payload.as_object();
    if (obj.size() != 3 || !obj.contains("slot") || !obj.contains("flag") || !obj.contains("revision")) {
        return {400, "schema"};
    }
    if (!obj.at("slot").is_int() || !obj.at("flag").is_int() || !obj.at("revision").is_str()) {
        return {400, "schema"};
    }
    int64_t slot = obj.at("slot").as_int();
    int64_t flag = obj.at("flag").as_int();
    std::string rev = obj.at("revision").as_str();
    if (slot < 0 || slot >= 100 || (flag != 0 && flag != 1) || (rev != "v1" && rev != "v2")) {
        return {400, "schema"};
    }
    auto db = lab::SqliteDb::open(db_path, 3000);
    db.exec_script("PRAGMA foreign_keys=ON");
    db.exec("BEGIN IMMEDIATE");
    try {
        auto due = db.query_one("SELECT due FROM schedule WHERE site=? AND slot=?", {site, slot});
        int64_t now = clock();
        if (!due || lab::as_int((*due)[0]) > now) {
            db.exec("ROLLBACK");
            return {422, "outside schedule"};
        }
        auto prev = db.query_one("SELECT flag,revision FROM observation WHERE site=? AND slot=?", {site, slot});
        if (prev) {
            db.exec("COMMIT");
            if (lab::as_int((*prev)[0]) == flag && lab::as_str((*prev)[1]) == rev) return {200, "duplicate"};
            return {409, "conflict"};
        }
        db.exec("INSERT INTO observation VALUES(?,?,?,?,?)", {site, slot, flag, rev, now});
        db.exec("COMMIT");
        return {201, "recorded"};
    } catch (...) {
        try { db.exec("ROLLBACK"); } catch (...) {}
        throw;
    }
}

inline lab::JsonArray view(const std::string& db_path, const std::string& site, int64_t now) {
    auto db = lab::SqliteDb::open(db_path);
    auto rows = db.query(
        "SELECT s.slot,s.due,o.visible,o.flag,p.enabled FROM schedule s "
        "JOIN policy p ON p.site=s.site "
        "LEFT JOIN observation o ON o.site=s.site AND o.slot=s.slot "
        "WHERE s.site=? AND s.due<=? ORDER BY s.slot",
        {site, now});
    lab::JsonArray out;
    for (const auto& r : rows) {
        int64_t slot = lab::as_int(r[0]), due = lab::as_int(r[1]), enabled = lab::as_int(r[4]);
        std::string state;
        if (lab::is_null(r[2])) state = (now <= due + 60) ? "pending" : "missing";
        else state = (lab::as_int(r[2]) > due + 60) ? "late" : "timely";
        lab::JsonVal sug = (state == "timely" && enabled && !lab::is_null(r[3])) ? lab::JsonVal(lab::as_int(r[3])) : lab::JsonVal(nullptr);
        out.push_back(lab::JsonObject{
            {"slot", slot}, {"due", due}, {"state", state}, {"suggestion", sug}});
    }
    return out;
}

inline std::string metrics(const std::string& db_path, const std::string& site, int64_t now) {
    auto rows = view(db_path, site, now);
    std::ostringstream out;
    out << "# HELP field_slots Scheduled slots past their deadline by receipt state.\n"
        << "# TYPE field_slots gauge\n";
    for (const std::string& st : {"timely", "late", "missing"}) {
        int count = 0;
        for (const auto& item : rows) {
            const auto& o = item.as_object();
            if (o.at("due").as_int() + 60 < now && o.at("state").as_str() == st) count++;
        }
        out << "field_slots{site=\"" << site << "\",state=\"" << st << "\"} " << count << "\n";
    }
    return out.str();
}

inline std::map<std::string, std::string> credentials() {
    std::map<std::string, std::string> out;
    for (const std::string& site : {"A", "B"}) {
        unsigned char buf[24];
        RAND_bytes(buf, sizeof(buf));
        std::ostringstream oss;
        oss << std::hex << std::setfill('0');
        for (unsigned char b : buf) oss << std::setw(2) << static_cast<unsigned>(b);
        out[site] = oss.str();
    }
    return out;
}

inline bool ct_equal(const std::string& a, const std::string& b) {
    if (a.size() != b.size()) return false;
    unsigned char diff = 0;
    for (size_t i = 0; i < a.size(); ++i) diff |= static_cast<unsigned char>(a[i] ^ b[i]);
    return diff == 0;
}

inline std::unique_ptr<lab::LoopbackServer> start_server(
    const std::string& db_path,
    const std::map<std::string, std::string>& tokens,
    const std::function<int64_t()>& clock,
    const std::function<bool(const std::string&, int64_t)>& drop_after_commit = {},
    int port = 0) {
    auto srv = std::make_unique<lab::LoopbackServer>(
        [=](const lab::HttpRequest& req) -> lab::HttpResponse {
            auto reply = [](int status, const lab::JsonVal& body) -> lab::HttpResponse {
                return {status, "application/json", body.dump(-1), false};
            };
            std::vector<std::string> parts;
            std::istringstream pss(req.path);
            std::string seg;
            while (std::getline(pss, seg, '/')) parts.push_back(seg);
            if (parts.size() != 3 || !tokens.contains(parts[1])) return reply(404, "route");
            const std::string& site = parts[1];
            const std::string& route = parts[2];

            auto auths = req.header_values("Authorization");
            if (auths.size() != 1 || !ct_equal(auths[0], "Bearer " + tokens.at(site))) {
                return reply(403, "denied");
            }
            try {
                if (req.method == "GET" && route == "slots") {
                    return reply(200, view(db_path, site, clock()));
                }
                if (req.method == "GET" && route == "metrics") {
                    return {200, "text/plain; version=0.0.4; charset=utf-8", metrics(db_path, site, clock()), false};
                }
                if (req.method != "POST" || route != "slots") return reply(404, "route");
                auto cls = req.header_values("Content-Length");
                if (cls.size() != 1 || !req.header_values("Transfer-Encoding").empty() ||
                    !std::all_of(cls[0].begin(), cls[0].end(), [](unsigned char c) { return std::isdigit(c); })) {
                    return reply(400, "framing");
                }
                size_t sz = std::stoull(cls[0]);
                if (sz < 1 || sz > 1024) return reply(413, "size");
                auto cts = req.header_values("Content-Type");
                if (cts.empty() || lab::HttpRequest::lower(cts[0]).find("application/json") != 0) {
                    return reply(415, "type");
                }
                if (req.body.size() != sz) return reply(400, "incomplete");
                auto obj = lab::parse_json(req.body, true);
                auto [status, msg] = accept(db_path, site, obj, clock);
                if (status == 201 && drop_after_commit && drop_after_commit(site, obj.as_object().at("slot").as_int())) {
                    return {201, "application/json", "", true};
                }
                return reply(status, msg);
            } catch (const lab::SqlError&) {
                return reply(503, "storage unavailable");
            } catch (const std::exception&) {
                return reply(400, "invalid input");
            }
        },
        port);
    srv->start_background();
    return srv;
}

}  // namespace field
