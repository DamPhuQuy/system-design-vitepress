#include "repair_drill.hpp"

#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <string>

namespace fs = std::filesystem;

static void check(bool ok, const char* msg) {
    if (!ok) throw std::runtime_error(msg);
}

int main(int argc, char** argv) {
    fs::path tmp = fs::temp_directory_path() / "cpp-rec-tests";
    fs::remove_all(tmp);
    fs::create_directories(tmp);

    // 1. Subprocess drill really commits
    {
        fs::path bin = fs::path(argv[0]).parent_path() / "repair_drill_bin";
        if (!fs::exists(bin)) bin = fs::path(argc > 1 ? argv[1] : "./repair_drill");
        fs::path target = tmp / "cli_out";
        std::string cmd = "\"" + bin.string() + "\" --out \"" + target.string() + "\" >/dev/null";
        check(std::system(cmd.c_str()) == 0, "cli drill failed");
        auto db = lab::SqliteDb::open((target / "recovery.sqlite").string());
        auto cnt = db.query_one("SELECT count(*) FROM repair_journal");
        check(cnt && lab::as_int((*cnt)[0]) == 1, "journal count != 1");
        check(recovery::row_state(db, "seat-1").as_object().at("owner").as_str() == "Alice", "seat-1 != Alice");
        check(recovery::row_state(db, "seat-2").as_object().at("owner").as_str() == "Bob", "seat-2 != Bob");
    }

    // 2. Missing source is not a delete
    {
        fs::path p = tmp / "t2.sqlite";
        recovery::setup(p);
        auto db = lab::SqliteDb::open(p.string());
        db.exec("DELETE FROM business_events WHERE seat_id='seat-3'");
        bool caught = false;
        try { recovery::build_manifest(db, "partial"); } catch (const std::invalid_argument& e) {
            caught = std::string(e.what()).find("missing source") != std::string::npos;
        }
        check(caught, "missing source accepted");
        check(recovery::row_state(db, "seat-3").as_object().at("owner").as_str() == "Dana", "seat-3 lost");
    }

    // 3. Rehashed delete requires separate authority
    {
        fs::path p = tmp / "t3.sqlite";
        recovery::setup(p);
        auto db = lab::SqliteDb::open(p.string());
        auto m = recovery::build_manifest(db, "edit");
        auto& c0 = m["changes"].as_array()[0].as_object();
        c0["after"] = nullptr;
        c0["after_hash"] = recovery::digest(nullptr);
        recovery::rehash_manifest(m);
        bool caught = false;
        try { recovery::validate_manifest(m); } catch (const std::invalid_argument& e) {
            caught = std::string(e.what()).find("deletion") != std::string::npos;
        }
        check(caught, "rehashed delete accepted");
    }

    // 4. Shared false history can pass
    {
        fs::path p = tmp / "t4.sqlite";
        recovery::setup(p);
        auto db = lab::SqliteDb::open(p.string());
        lab::JsonVal wrong = lab::JsonObject{
            {"event_id", "evt-001"}, {"seat_id", "seat-1"}, {"revision", int64_t(7)},
            {"owner", "Mallory"}, {"status", "active"}};
        db.exec("UPDATE business_events SET owner=?, payload_hash=? WHERE event_id=?",
                {std::string("Mallory"), recovery::digest(wrong), std::string("evt-001")});
        recovery::apply_manifest(db, recovery::build_manifest(db, "shared-error"));
        for (const auto& [k, exp] : recovery::expected_rows(db)) {
            check(recovery::row_state(db, k) == exp, "expected row mismatch");
        }
        check(recovery::row_state(db, "seat-1").as_object().at("owner").as_str() == "Mallory", "expected Mallory");
    }

    // 5. Changed second key rolls back first write
    {
        fs::path p = tmp / "t5.sqlite";
        recovery::setup(p);
        auto db = lab::SqliteDb::open(p.string());
        auto m = recovery::build_manifest(db, "drift");
        auto before = recovery::row_state(db, "seat-1");
        db.exec("INSERT INTO seats VALUES ('seat-2','NewOwner',5,'active')");
        bool caught = false;
        try { recovery::apply_manifest(db, m); } catch (const std::invalid_argument& e) {
            caught = std::string(e.what()).find("preimage changed") != std::string::npos;
        }
        check(caught, "drift accepted");
        check(recovery::row_state(db, "seat-1") == before, "seat-1 not rolled back");
        check(recovery::row_state(db, "seat-2").as_object().at("owner").as_str() == "NewOwner", "seat-2 lost");
        auto cnt = db.query_one("SELECT count(*) FROM repair_journal");
        check(cnt && lab::as_int((*cnt)[0]) == 0, "journal not empty");
    }

    fs::remove_all(tmp);
    std::cout << "Ran 5 C++ recovery evidence tests: OK\n";
    return 0;
}
