#include "service.hpp"

#include <unistd.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <barrier>
#include <filesystem>
#include <iostream>
#include <map>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

namespace fs = std::filesystem;

static void check(bool ok, const std::string& msg) {
    if (!ok) throw std::runtime_error(msg);
}

static std::pair<int, lab::JsonVal> req(int port, const std::map<std::string, std::string>& tokens,
                                        const std::string& site, const lab::JsonVal* body = nullptr,
                                        const std::string& actor = "", const std::string& route = "slots") {
    std::string act = actor.empty() ? site : actor;
    std::map<std::string, std::string> headers{
        {"Authorization", "Bearer " + tokens.at(act)},
        {"Content-Type", "application/json"},
    };
    std::string raw;
    if (body != nullptr) raw = body->is_str() ? body->as_str() : body->dump(-1);
    auto res = lab::http_request("127.0.0.1", port, body ? "POST" : "GET", "/" + site + "/" + route,
                                 headers, body ? &raw : nullptr);
    if (!res.transport_error.empty()) return {0, "unknown"};
    if (route == "metrics") return {res.status, res.body};
    return {res.status, lab::parse_json(res.body)};
}

static void backup(const std::string& src_path, const std::string& dst_path) {
    auto src = lab::SqliteDb::open(src_path);
    auto dst = lab::SqliteDb::open(dst_path);
    src.backup_to(dst);
    auto r = dst.query_one("PRAGMA integrity_check");
    check(r && lab::as_str((*r)[0]) == "ok", "backup integrity");
}

static int64_t obs_count(const std::string& path) {
    auto db = lab::SqliteDb::open(path);
    auto r = db.query_one("SELECT COUNT(*) FROM observation");
    return lab::as_int((*r)[0]);
}

static lab::JsonObject transport_trial(const fs::path& root) {
    std::string db = (root / "transport.db").string();
    std::string queue = (root / "edge.db").string();
    field::create_db(db, 0);
    std::atomic<int64_t> now{5};
    auto tokens = field::credentials();
    lab::JsonVal item = lab::JsonObject{{"slot", int64_t(0)}, {"revision", "v1"}, {"flag", int64_t(1)}};
    {
        auto edge = lab::SqliteDb::open(queue);
        edge.exec_script("CREATE TABLE pending(slot INTEGER PRIMARY KEY,payload TEXT)");
        edge.exec("INSERT INTO pending VALUES(0,?)", {item.dump(-1)});
    }
    {
        auto srv = field::start_server(db, tokens, [&]() { return now.load(); },
                                       [](const std::string&, int64_t) { return true; });
        check(req(srv->port(), tokens, "A", &item).first == 0, "expected ambiguous commit");
    }
    now.store(250);
    std::vector<int> race(2);
    lab::JsonVal original;
    std::string restored = (root / "restored.db").string();
    {
        auto srv = field::start_server(db, tokens, [&]() { return now.load(); });
        int port = srv->port();
        {
            auto edge = lab::SqliteDb::open(queue);
            auto row = edge.query_one("SELECT payload FROM pending");
            lab::JsonVal body = lab::parse_json(lab::as_str((*row)[0]));
            auto r = req(port, tokens, "A", &body);
            check(r.first == 200 && r.second.as_str() == "duplicate", "retry");
            edge.exec("DELETE FROM pending WHERE slot=0");
        }
        check(req(port, tokens, "A").second.as_array()[0].as_object().at("state").as_str() == "timely", "timely");
        check(req(port, tokens, "B", nullptr, "A").first == 403, "tenant read");
        check(req(port, tokens, "B", &item, "A").first == 403, "tenant write");
        check(req(port, tokens, "B", nullptr, "A", "metrics").first == 403, "tenant metrics");
        lab::JsonVal dup_raw = std::string(R"({"flag":0,"flag":1,"revision":"v1","slot":1})");
        check(req(port, tokens, "A", &dup_raw).first == 400, "ambiguous JSON");
        lab::JsonVal fut = lab::JsonObject{{"slot", int64_t(3)}, {"revision", "v1"}, {"flag", int64_t(1)}};
        check(req(port, tokens, "A", &fut).first == 422, "future slot");
        lab::JsonVal b0 = lab::JsonObject{{"slot", int64_t(0)}, {"revision", "v1"}, {"flag", int64_t(0)}};
        check(req(port, tokens, "B", &b0).first == 201, "independent site");
        check(req(port, tokens, "B").second.as_array()[0].as_object().at("suggestion").is_null(), "late suggestion");

        std::barrier bar(2);
        std::vector<std::thread> ts;
        for (int i = 0; i < 2; ++i) {
            ts.emplace_back([&, i]() {
                bar.arrive_and_wait();
                lab::JsonVal ev = lab::JsonObject{{"slot", int64_t(1)}, {"revision", "v1"}, {"flag", int64_t(i)}};
                race[i] = req(port, tokens, "A", &ev).first;
            });
        }
        for (auto& t : ts) t.join();
        std::sort(race.begin(), race.end());
        check((race == std::vector<int>{201, 409}), "conflicting writers");

        original = req(port, tokens, "A").second;
        check(original.as_array()[1].as_object().at("state").as_str() == "late" &&
                  original.as_array()[2].as_object().at("state").as_str() == "pending",
              "state boundaries");
        backup(db, restored);
        lab::JsonVal post_bk = lab::JsonObject{{"slot", int64_t(2)}, {"revision", "v1"}, {"flag", int64_t(1)}};
        check(req(port, tokens, "A", &post_bk).first == 201, "post-backup write");
    }
    check(obs_count(db) == 4, "source count");
    check(obs_count(restored) == 3, "restore count");
    {
        auto srv = field::start_server(restored, tokens, [&]() { return now.load(); });
        auto got = req(srv->port(), tokens, "A").second;
        check(got == original, "restored read path");
        check(got.as_array()[2].as_object().at("state").as_str() == "pending", "missing later write");
    }
    return {
        {"lost_reply", "retried after reopen"},
        {"race", lab::JsonArray{int64_t(race[0]), int64_t(race[1])}},
        {"source_rows", int64_t(4)},
        {"restored_rows", int64_t(3)},
        {"release", "hold until post-backup write reconciled"},
    };
}

static lab::JsonObject pilot(const fs::path& root, const std::string& mode) {
    std::string db = (root / (mode + ".db")).string();
    field::create_db(db, 0);
    auto tokens = field::credentials();
    std::atomic<int64_t> now{0};
    struct Ev { int64_t visible; std::string site; int64_t slot; int64_t flag; std::string rev; };
    std::vector<Ev> events;
    for (const std::string& site : {"A", "B"}) {
        for (int64_t i = 0; i < 100; ++i) {
            bool shifted = (site == "B" && mode == "drift");
            int64_t flag = (i % 10 == (shifted ? 1 : 0)) ? 1 : 0;
            int64_t due = i * 120;
            int64_t visible = due + 10;
            if (mode == "link" && site == "B") {
                if (i >= 30 && i < 35) continue;
                if (i >= 10 && i < 30) visible = 3610;
            }
            events.push_back({visible, site, i, flag, shifted ? "v2" : "v1"});
        }
    }
    std::sort(events.begin(), events.end(), [](const Ev& a, const Ev& b) {
        if (a.visible != b.visible) return a.visible < b.visible;
        if (a.site != b.site) return a.site < b.site;
        return a.slot < b.slot;
    });

    auto srv = field::start_server(db, tokens, [&]() { return now.load(); });
    int port = srv->port();
    for (const auto& e : events) {
        now.store(e.visible);
        lab::JsonVal ev = lab::JsonObject{{"slot", e.slot}, {"flag", e.flag}, {"revision", e.rev}};
        check(req(port, tokens, e.site, &ev).first == 201, "first delivery");
        if (e.slot % 5 == 0) check(req(port, tokens, e.site, &ev).first == 200, "duplicate delivery");
    }
    now.store(12100);
    lab::JsonObject report;
    for (const std::string& site : {"A", "B"}) {
        auto [st, body] = req(port, tokens, site);
        const auto& rows = body.as_array();
        check(st == 200 && rows.size() == 100, "roster");
        int timely = 0, late = 0, missing = 0, flags = 0, true_flags = 0;
        for (const auto& rr : rows) {
            const auto& r = rr.as_object();
            std::string state = r.at("state").as_str();
            if (state == "timely") timely++;
            else if (state == "late") late++;
            else if (state == "missing") missing++;
            if (!r.at("suggestion").is_null() && r.at("suggestion").as_int() == 1) {
                flags++;
                if (r.at("slot").as_int() % 10 == 0) true_flags++;
            }
        }
        auto [mst, mtxt] = req(port, tokens, site, nullptr, "", "metrics");
        check(mst == 200, "scrape");
        std::string ms = mtxt.as_str();
        for (const auto& [k, v] : std::vector<std::pair<std::string, int>>{
                 {"timely", timely}, {"late", late}, {"missing", missing}}) {
            check(ms.find("field_slots{site=\"" + site + "\",state=\"" + k + "\"} " + std::to_string(v)) != std::string::npos,
                  "metric mismatch");
        }
        bool hold = timely < 95 || true_flags < 9;
        if (hold) {
            auto c = lab::SqliteDb::open(db);
            c.exec("UPDATE policy SET enabled=0 WHERE site=?", {site});
            auto after = req(port, tokens, site).second.as_array();
            for (const auto& rr : after) check(rr.as_object().at("suggestion").is_null(), "containment");
        }
        report[site] = lab::JsonObject{
            {"timely", int64_t(timely)}, {"late", int64_t(late)}, {"missing", int64_t(missing)},
            {"flags", int64_t(flags)}, {"correct_flags", int64_t(true_flags)}, {"issues", int64_t(10)},
            {"decision", hold ? "manual fallback" : "continue shadow only"},
        };
    }
    check(req(port, tokens, "A").second.as_array()[0].as_object().at("suggestion").as_int() == 1, "unaffected site");
    const auto& b = report.at("B").as_object();
    std::map<std::string, std::array<int64_t, 4>> exp{
        {"normal", {100, 0, 0, 10}},
        {"link", {75, 20, 5, 7}},
        {"drift", {100, 0, 0, 0}},
    };
    std::array<int64_t, 4> got{b.at("timely").as_int(), b.at("late").as_int(), b.at("missing").as_int(), b.at("correct_flags").as_int()};
    check(got == exp.at(mode), "pilot outcome");
    return report;
}

int main() {
    fs::path tmp = fs::temp_directory_path() / ("cpp-field-" + std::to_string(::getpid()));
    fs::remove_all(tmp);
    fs::create_directories(tmp);
    try {
        lab::JsonObject evidence{
            {"scope", "Synthetic clocks and labels. Real loopback HTTP and local SQLite."},
            {"transport", transport_trial(tmp)},
            {"normal", pilot(tmp, "normal")},
            {"link", pilot(tmp, "link")},
            {"drift", pilot(tmp, "drift")},
        };
        std::cout << lab::JsonVal(std::move(evidence)).dump(2) << "\n";
    } catch (...) {
        fs::remove_all(tmp);
        throw;
    }
    fs::remove_all(tmp);
    return 0;
}
