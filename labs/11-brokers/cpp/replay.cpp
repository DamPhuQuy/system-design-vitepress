#include "json.hpp"
#include "sqlite_db.hpp"

#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;

class Ledger {
public:
    explicit Ledger(std::string db_path) : path_(std::move(db_path)) {
        auto db = lab::SqliteDb::open(path_);
        db.exec_script(
            "CREATE TABLE inbox(event TEXT PRIMARY KEY, amount INTEGER NOT NULL);"
            "CREATE TABLE credit(event TEXT, amount INTEGER NOT NULL);");
    }

    int64_t apply(const std::string& payload) {
        auto e = lab::parse_json(payload).as_object();
        std::string key = e.at("event").as_str();
        int64_t amount = e.at("amount").as_int();
        auto db = lab::SqliteDb::open(path_);
        db.exec("BEGIN IMMEDIATE");
        try {
            int64_t inserted = db.exec("INSERT INTO inbox VALUES(?,?) ON CONFLICT(event) DO NOTHING",
                                       {key, amount});
            if (inserted > 0) {
                db.exec("INSERT INTO credit VALUES(?,?)", {key, amount});
            } else {
                auto old = db.query_one("SELECT amount FROM inbox WHERE event=?", {key});
                if (!old || lab::as_int((*old)[0]) != amount) {
                    throw std::invalid_argument("conflicting payload");
                }
            }
            db.exec("COMMIT");
            std::cout << (inserted ? "committed" : "replay suppressed") << " " << key << "\n";
            return inserted;
        } catch (...) {
            try { db.exec("ROLLBACK"); } catch (...) {}
            throw;
        }
    }

    std::vector<std::pair<std::string, int64_t>> rows() {
        auto db = lab::SqliteDb::open(path_);
        std::vector<std::pair<std::string, int64_t>> out;
        for (const auto& r : db.query("SELECT event, amount FROM credit ORDER BY event")) {
            out.emplace_back(lab::as_str(r[0]), lab::as_int(r[1]));
        }
        return out;
    }

private:
    std::string path_;
};

static std::string make_event(const std::string& key, int64_t amount) {
    return lab::JsonVal(lab::JsonObject{{"event", key}, {"amount", amount}}).dump();
}

static void require(bool ok, const char* why) {
    if (!ok) throw std::runtime_error(why);
}

int main(int argc, char** argv) {
    std::string mode = argc > 1 ? argv[1] : "ledger";
    std::string out_dir;
    for (int i = 2; i < argc; ++i) {
        if (std::string(argv[i]) == "--out" && i + 1 < argc) out_dir = argv[++i];
    }
    if (mode != "ledger") {
        std::cerr << "Mode '" << mode << "' requires external broker libraries; use python/replay.py.\n";
        return 2;
    }
    fs::path folder;
    bool cleanup = false;
    if (out_dir.empty()) {
        folder = fs::temp_directory_path() / "cpp-replay-lab";
        fs::remove_all(folder);
        fs::create_directories(folder);
        cleanup = true;
    } else {
        folder = out_dir;
        fs::create_directories(folder);
    }
    try {
        Ledger db((folder / "ledger.db").string());
        require(db.apply(make_event("one", 5)) == 1, "first");
        require(db.apply(make_event("one", 5)) == 0, "retry");
        bool rejected = false;
        try {
            db.apply(make_event("one", 9));
        } catch (const std::invalid_argument& exc) {
            require(std::string(exc.what()) == "conflicting payload", "unexpected rejection");
            rejected = true;
        }
        require(rejected, "conflicting reuse accepted");
        auto r = db.rows();
        require(r.size() == 1 && r[0].first == "one" && r[0].second == 5, "wrong effects");
        std::cout << "Local ledger only. No broker contacted.\n";
    } catch (...) {
        if (cleanup) fs::remove_all(folder);
        throw;
    }
    if (cleanup) fs::remove_all(folder);
    return 0;
}
