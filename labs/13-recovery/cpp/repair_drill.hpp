#pragma once

#include "json.hpp"
#include "sha256.hpp"
#include "sqlite_db.hpp"

#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>
#include <optional>
#include <set>
#include <stdexcept>
#include <string>
#include <vector>

namespace recovery {

namespace fs = std::filesystem;

inline std::string digest(const lab::JsonVal& v) {
    return lab::sha256_hex(v.dump(-1));
}

inline lab::JsonVal row_state(lab::SqliteDb& db, const std::string& key) {
    auto r = db.query_one("SELECT owner, revision, status FROM seats WHERE seat_id=?", {key});
    if (!r) return nullptr;
    return lab::JsonObject{
        {"owner", lab::as_str((*r)[0])},
        {"revision", lab::as_int((*r)[1])},
        {"status", lab::as_str((*r)[2])},
    };
}

inline void record(lab::SqliteDb& db, const std::string& key, const lab::JsonVal& state) {
    if (state.is_null()) {
        db.exec("DELETE FROM seats WHERE seat_id=?", {key});
    } else {
        const auto& o = state.as_object();
        db.exec(
            "INSERT INTO seats(seat_id,owner,revision,status) VALUES(?,?,?,?) "
            "ON CONFLICT(seat_id) DO UPDATE SET owner=excluded.owner, "
            "revision=excluded.revision,status=excluded.status",
            {key, o.at("owner").as_str(), o.at("revision").as_int(), o.at("status").as_str()});
    }
}

inline void setup(const fs::path& path) {
    auto db = lab::SqliteDb::open(path.string());
    db.exec_script(
        "PRAGMA foreign_keys=ON;"
        "CREATE TABLE seats(seat_id TEXT PRIMARY KEY, owner TEXT NOT NULL, revision INTEGER NOT NULL, status TEXT NOT NULL);"
        "CREATE TABLE business_events(event_id TEXT PRIMARY KEY, seat_id TEXT NOT NULL, revision INTEGER NOT NULL, owner TEXT NOT NULL, status TEXT NOT NULL, payload_hash TEXT NOT NULL);"
        "CREATE TABLE repair_journal(repair_id TEXT PRIMARY KEY, manifest_hash TEXT NOT NULL, committed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);"
        "CREATE TABLE external_effects(effect_id TEXT PRIMARY KEY, kind TEXT NOT NULL, state TEXT NOT NULL);"
        "CREATE TABLE effect_reconciliation(repair_id TEXT NOT NULL, effect_id TEXT NOT NULL, disposition TEXT NOT NULL, PRIMARY KEY(repair_id,effect_id));");
    struct Ev { const char* id; const char* seat; int64_t rev; const char* owner; const char* status; };
    Ev events[] = {
        {"evt-001", "seat-1", 7, "Alice", "active"},
        {"evt-002", "seat-2", 4, "Bob", "active"},
        {"evt-003", "seat-3", 9, "Carol", "active"},
        {"evt-004", "seat-3", 11, "Dana", "active"},
        {"evt-005", "seat-3", 12, "Dana", "active"},
    };
    db.exec("BEGIN");
    for (const auto& e : events) {
        lab::JsonVal body = lab::JsonObject{
            {"event_id", e.id}, {"seat_id", e.seat}, {"revision", e.rev}, {"owner", e.owner}, {"status", e.status}};
        db.exec("INSERT INTO business_events VALUES(?,?,?,?,?,?)",
                {std::string(e.id), std::string(e.seat), e.rev, std::string(e.owner), std::string(e.status), digest(body)});
    }
    record(db, "seat-1", lab::JsonObject{{"owner", "Mallory"}, {"revision", int64_t(7)}, {"status", "active"}});
    record(db, "seat-3", lab::JsonObject{{"owner", "Dana"}, {"revision", int64_t(12)}, {"status", "active"}});
    db.exec("INSERT INTO external_effects VALUES('receipt-1','email','sent')");
    db.exec("COMMIT");
}

inline std::map<std::string, lab::JsonVal> expected_rows(lab::SqliteDb& db) {
    std::map<std::string, lab::JsonVal> latest;
    for (const auto& r : db.query(
             "SELECT event_id,seat_id,revision,owner,status,payload_hash "
             "FROM business_events ORDER BY seat_id,revision,event_id")) {
        std::string eid = lab::as_str(r[0]), sid = lab::as_str(r[1]), owner = lab::as_str(r[3]),
                    status = lab::as_str(r[4]), phash = lab::as_str(r[5]);
        int64_t rev = lab::as_int(r[2]);
        lab::JsonVal body = lab::JsonObject{
            {"event_id", eid}, {"seat_id", sid}, {"revision", rev}, {"owner", owner}, {"status", status}};
        if (digest(body) != phash) throw std::invalid_argument("event payload hash mismatch: " + eid);
        lab::JsonVal cur = lab::JsonObject{{"owner", owner}, {"revision", rev}, {"status", status}};
        auto it = latest.find(sid);
        if (it != latest.end()) {
            int64_t prev_rev = it->second.as_object().at("revision").as_int();
            if (prev_rev == rev && it->second != cur) {
                throw std::invalid_argument("conflicting business history at " + sid);
            }
            if (rev > prev_rev) it->second = cur;
        } else {
            latest[sid] = cur;
        }
    }
    return latest;
}

inline void rehash_manifest(lab::JsonObject& m) {
    lab::JsonObject body = m;
    body.erase("manifest_hash");
    m["manifest_hash"] = digest(body);
}

inline lab::JsonObject build_manifest(lab::SqliteDb& db, const std::string& repair_id) {
    auto expected = expected_rows(db);
    std::set<std::string> keys;
    for (const auto& [k, _] : expected) keys.insert(k);
    for (const auto& r : db.query("SELECT seat_id FROM seats")) keys.insert(lab::as_str(r[0]));

    lab::JsonArray changes;
    for (const auto& key : keys) {
        lab::JsonVal before = row_state(db, key);
        auto it = expected.find(key);
        lab::JsonVal after = (it == expected.end()) ? lab::JsonVal(nullptr) : it->second;
        if (!before.is_null() && after.is_null()) {
            throw std::invalid_argument("missing source for existing row " + key + "; quarantine for review");
        }
        if (before == after) continue;
        if (!before.is_null() && !after.is_null() &&
            before.as_object().at("revision").as_int() > after.as_object().at("revision").as_int()) {
            throw std::invalid_argument("refusing stale source for newer target row " + key);
        }
        changes.push_back(lab::JsonObject{
            {"key", key},
            {"before", before},
            {"before_hash", digest(before)},
            {"after", after},
            {"after_hash", digest(after)},
            {"reason", "replay of verified business event history"},
        });
    }
    lab::JsonObject m{
        {"repair_id", repair_id},
        {"source", "business_events snapshot sha256"},
        {"changes", std::move(changes)},
    };
    rehash_manifest(m);
    return m;
}

inline void validate_manifest(const lab::JsonObject& m) {
    lab::JsonObject body = m;
    body.erase("manifest_hash");
    if (!m.contains("manifest_hash") || digest(body) != m.at("manifest_hash").as_str()) {
        throw std::invalid_argument("manifest hash mismatch");
    }
    for (const auto& item : m.at("changes").as_array()) {
        const auto& c = item.as_object();
        if (c.at("after").is_null()) throw std::invalid_argument("deletion requires separate evidence and approval");
        if (digest(c.at("before")) != c.at("before_hash").as_str()) throw std::invalid_argument("preimage hash mismatch");
        if (digest(c.at("after")) != c.at("after_hash").as_str()) throw std::invalid_argument("postimage hash mismatch");
    }
}

inline std::string apply_manifest(lab::SqliteDb& db, const lab::JsonObject& m, bool fail_before_commit = false) {
    validate_manifest(m);
    auto prior = db.query_one("SELECT manifest_hash FROM repair_journal WHERE repair_id=?",
                              {m.at("repair_id").as_str()});
    if (prior) {
        if (lab::as_str((*prior)[0]) != m.at("manifest_hash").as_str()) {
            throw std::invalid_argument("repair ID already used for another manifest");
        }
        return "already-committed";
    }
    db.exec("BEGIN IMMEDIATE");
    try {
        for (const auto& item : m.at("changes").as_array()) {
            const auto& c = item.as_object();
            std::string key = c.at("key").as_str();
            lab::JsonVal current = row_state(db, key);
            if (current != c.at("before") || digest(current) != c.at("before_hash").as_str()) {
                throw std::invalid_argument("preimage changed since review: " + key);
            }
            record(db, key, c.at("after"));
        }
        if (fail_before_commit) throw std::runtime_error("simulated process failure before commit");
        db.exec("INSERT INTO repair_journal(repair_id,manifest_hash) VALUES(?,?)",
                {m.at("repair_id").as_str(), m.at("manifest_hash").as_str()});
        db.exec("COMMIT");
        return "committed";
    } catch (...) {
        try { db.exec("ROLLBACK"); } catch (...) {}
        throw;
    }
}

inline std::string read_bytes(const fs::path& p) {
    std::ifstream ifs(p, std::ios::binary);
    return std::string(std::istreambuf_iterator<char>(ifs), std::istreambuf_iterator<char>());
}

inline void write_json(const fs::path& p, const lab::JsonVal& v) {
    std::ofstream ofs(p, std::ios::binary);
    ofs << v.dump(2) << "\n";
    ofs.close();
    fs::permissions(p, fs::perms::owner_read | fs::perms::group_read | fs::perms::others_read);
}

inline void require(bool cond, const std::string& msg) {
    if (!cond) throw std::runtime_error(msg);
}

inline void run_drill(const fs::path& out) {
    if (fs::exists(out) && !fs::is_empty(out)) throw std::runtime_error("output directory is not empty");
    fs::create_directories(out);
    fs::path dbpath = out / "recovery.sqlite";
    setup(dbpath);

    auto db = lab::SqliteDb::open(dbpath.string());
    db.exec_script("PRAGMA wal_checkpoint(FULL)");
    db.close();

    fs::path source_path = out / "evidence.sqlite";
    std::string raw_db = read_bytes(dbpath);
    {
        std::ofstream ofs(source_path, std::ios::binary);
        ofs.write(raw_db.data(), static_cast<std::streamsize>(raw_db.size()));
    }
    fs::permissions(source_path, fs::perms::owner_read | fs::perms::group_read | fs::perms::others_read);
    std::string source_hash = lab::sha256_hex(raw_db);

    db = lab::SqliteDb::open(dbpath.string());
    auto before1 = row_state(db, "seat-1");
    auto before2 = row_state(db, "seat-2");
    auto before3 = row_state(db, "seat-3");

    auto manifest = build_manifest(db, "repair-2026-001");
    manifest["source_file_sha256"] = source_hash;
    rehash_manifest(manifest);
    write_json(out / "repair-manifest.json", manifest);

    auto tampered = manifest;
    tampered["changes"].as_array()[0].as_object()["after"].as_object()["owner"] = "Mallory";
    bool caught = false;
    try { validate_manifest(tampered); } catch (const std::invalid_argument& e) {
        caught = std::string(e.what()).find("hash mismatch") != std::string::npos;
    }
    require(caught, "tampered manifest accepted");

    std::string drift = manifest["changes"].as_array()[0].as_object()["key"].as_str();
    lab::JsonVal drift_state = row_state(db, drift);
    db.exec("BEGIN");
    record(db, drift, lab::JsonObject{
        {"owner", "ConcurrentEdit"},
        {"revision", drift_state.as_object().at("revision")},
        {"status", drift_state.as_object().at("status")},
    });
    db.exec("COMMIT");

    caught = false;
    try { apply_manifest(db, manifest); } catch (const std::invalid_argument& e) {
        caught = std::string(e.what()).find("preimage changed") != std::string::npos;
    }
    require(caught, "concurrent preimage change was overwritten");
    require(row_state(db, "seat-2") == before2, "seat-2 changed");

    db.exec("BEGIN");
    record(db, drift, drift_state);
    db.exec("COMMIT");
    manifest = build_manifest(db, "repair-2026-002");
    manifest["source_file_sha256"] = source_hash;
    rehash_manifest(manifest);
    write_json(out / "repair-manifest-approved.json", manifest);

    caught = false;
    try { apply_manifest(db, manifest, true); } catch (const std::runtime_error& e) {
        caught = std::string(e.what()).find("simulated process failure") != std::string::npos;
    }
    require(caught, "simulated failure did not occur");
    require(row_state(db, "seat-1") == before1 && row_state(db, "seat-2") == before2, "rollback failed");
    require(apply_manifest(db, manifest) == "committed", "repair failed to commit");
    auto after1 = row_state(db, "seat-1"), after2 = row_state(db, "seat-2"), after3 = row_state(db, "seat-3");
    require(apply_manifest(db, manifest) == "already-committed", "replay mismatch");
    require(row_state(db, "seat-1") == after1 && row_state(db, "seat-2") == after2 && row_state(db, "seat-3") == after3, "replay mutated state");

    require(lab::sha256_hex(read_bytes(source_path)) == source_hash, "preserved evidence changed");
    auto ro = lab::SqliteDb::open_readonly("file:" + fs::canonical(source_path).string());
    auto expected = expected_rows(ro);
    ro.close();
    std::map<std::string, lab::JsonVal> actual;
    for (const auto& r : db.query("SELECT seat_id,owner,revision,status FROM seats")) {
        actual[lab::as_str(r[0])] = lab::JsonObject{
            {"owner", lab::as_str(r[1])}, {"revision", lab::as_int(r[2])}, {"status", lab::as_str(r[3])}};
    }
    require(actual == expected, "actual != expected");
    require(after3 == before3, "seat-3 changed");
    auto eff = db.query_one("SELECT state FROM external_effects WHERE effect_id='receipt-1'");
    require(eff && lab::as_str((*eff)[0]) == "sent", "external effect altered");
    auto rec = db.query_one("SELECT COUNT(*) FROM effect_reconciliation");
    require(rec && lab::as_int((*rec)[0]) == 0, "unexpected reconciliation");

    lab::JsonArray changed_keys;
    std::string keys_joined;
    for (const auto& c : manifest["changes"].as_array()) {
        std::string k = c.as_object().at("key").as_str();
        changed_keys.emplace_back(k);
        if (!keys_joined.empty()) keys_joined += ",";
        keys_joined += k;
    }
    lab::JsonObject report{
        {"repair_id", manifest["repair_id"]},
        {"source_evidence_sha256", source_hash},
        {"manifest_sha256", manifest["manifest_hash"]},
        {"changed_keys", changed_keys},
        {"preserved_newer_key", "seat-3"},
        {"external_effects_replayed", false},
    };
    write_json(out / "repair-result.json", report);
    std::cout << "PASS: selective repair, rollback, replay, and validation; evidence: " << out.string() << "\n";
    std::cout << "changed=" << keys_joined << "; preserved=seat-3; external effects replayed=0\n";
}

}  // namespace recovery
