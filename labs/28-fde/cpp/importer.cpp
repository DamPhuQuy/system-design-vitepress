#include "sqlite_db.hpp"

#include <iostream>
#include <optional>
#include <stdexcept>
#include <string>
#include <tuple>
#include <vector>

static std::string apply_event(lab::SqliteDb& db, const std::string& tenant, const std::string& ticket,
                               int64_t rev, const std::optional<std::string>& category) {
    db.exec("BEGIN");
    try {
        auto old = db.query_one("SELECT rev, category FROM current_case WHERE tenant=? AND ticket=?", {tenant, ticket});
        if (old && rev < lab::as_int((*old)[0])) {
            db.exec("COMMIT");
            return "stale";
        }
        if (old && rev == lab::as_int((*old)[0])) {
            std::optional<std::string> old_cat;
            if (!lab::is_null((*old)[1])) old_cat = lab::as_str((*old)[1]);
            if (old_cat == category) {
                db.exec("COMMIT");
                return "duplicate";
            }
            db.exec("INSERT OR IGNORE INTO conflict VALUES(?,?,?)", {tenant, ticket, rev});
            db.exec("COMMIT");
            return "investigate";
        }
        lab::SqlVal cat_val = category ? lab::SqlVal(*category) : lab::SqlVal(nullptr);
        db.exec(
            "INSERT INTO current_case VALUES(?,?,?,?) "
            "ON CONFLICT(tenant,ticket) DO UPDATE SET rev=excluded.rev, category=excluded.category",
            {tenant, ticket, rev, cat_val});
        db.exec("COMMIT");
        return "applied";
    } catch (...) {
        try { db.exec("ROLLBACK"); } catch (...) {}
        throw;
    }
}

static void check(bool ok, const char* msg) {
    if (!ok) throw std::runtime_error(msg);
}

int main() {
    auto db = lab::SqliteDb::open(":memory:");
    db.exec_script(
        "CREATE TABLE current_case(tenant TEXT, ticket TEXT, rev INTEGER NOT NULL, category TEXT, PRIMARY KEY(tenant, ticket));"
        "CREATE TABLE conflict(tenant TEXT, ticket TEXT, rev INTEGER NOT NULL, PRIMARY KEY(tenant, ticket, rev));");

    std::vector<std::tuple<std::string, std::string, int64_t, std::optional<std::string>>> events{
        {"east", "007", 3, "course"},
        {"west", "007", 1, "billing"},
        {"east", "007", 3, "course"},
        {"west", "007", 1, "course"},
        {"east", "007", 5, std::nullopt},
        {"east", "007", 4, "course"},
    };
    std::vector<std::string> results;
    for (const auto& [t, tk, rv, cat] : events) results.push_back(apply_event(db, t, tk, rv, cat));

    std::vector<std::string> expected{"applied", "applied", "duplicate", "investigate", "applied", "stale"};
    check(results == expected, "results mismatch");
    auto rows = db.query("SELECT tenant, ticket, rev, category FROM current_case ORDER BY tenant");
    check(rows.size() == 2 && lab::as_str(rows[0][0]) == "east" && lab::as_int(rows[0][2]) == 5 &&
              lab::is_null(rows[0][3]) && lab::as_str(rows[1][0]) == "west" &&
              lab::as_int(rows[1][2]) == 1 && lab::as_str(rows[1][3]) == "billing",
          "rows mismatch");
    auto issues = db.query("SELECT tenant, ticket, rev FROM conflict");
    check(issues.size() == 1 && lab::as_str(issues[0][0]) == "west" &&
              lab::as_str(issues[0][1]) == "007" && lab::as_int(issues[0][2]) == 1,
          "issues mismatch");
    std::cout << "C++ FDE importer checks passed.\n";
    return 0;
}
