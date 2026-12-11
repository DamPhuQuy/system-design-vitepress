#include "json.hpp"
#include "sha256.hpp"
#include "sqlite_db.hpp"

#include <unistd.h>
#include <array>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>
#include <numeric>
#include <regex>
#include <set>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;

struct Rejected : std::invalid_argument {
    using std::invalid_argument::invalid_argument;
};

static void need(bool cond, const std::string& reason) {
    if (!cond) throw Rejected(reason);
}

static void check(bool cond, const std::string& reason) {
    if (!cond) throw std::runtime_error(reason);
}

static std::string read_bytes(const fs::path& p) {
    std::ifstream ifs(p, std::ios::binary);
    return std::string(std::istreambuf_iterator<char>(ifs), std::istreambuf_iterator<char>());
}

static std::vector<std::vector<std::string>> parse_csv_strict(const std::string& text) {
    std::vector<std::vector<std::string>> rows;
    std::vector<std::string> row;
    std::string field;
    bool in_quotes = false;
    bool field_start = true;
    for (size_t i = 0; i < text.size(); ++i) {
        char ch = text[i];
        if (in_quotes) {
            if (ch == '"') {
                if (i + 1 < text.size() && text[i + 1] == '"') {
                    field.push_back('"');
                    ++i;
                } else {
                    in_quotes = false;
                }
            } else {
                field.push_back(ch);
            }
            field_start = false;
        } else if (ch == '"' && field_start) {
            in_quotes = true;
            field_start = false;
        } else if (ch == '"') {
            throw Rejected("encoding or quoting");
        } else if (ch == ',') {
            row.push_back(std::move(field));
            field.clear();
            field_start = true;
        } else if (ch == '\n' || ch == '\r') {
            if (ch == '\r' && i + 1 < text.size() && text[i + 1] == '\n') ++i;
            row.push_back(std::move(field));
            rows.push_back(std::move(row));
            field.clear();
            row.clear();
            field_start = true;
        } else {
            field.push_back(ch);
            field_start = false;
        }
    }
    if (in_quotes) throw Rejected("encoding or quoting");
    if (!field_start || !row.empty()) {
        row.push_back(std::move(field));
        rows.push_back(std::move(row));
    }
    return rows;
}

static std::vector<std::vector<std::string>> parse_table(const std::string& payload, const std::vector<std::string>& expected) {
    auto all = parse_csv_strict(payload);
    need(!all.empty() && all[0] == expected, "schema");
    all.erase(all.begin());
    for (const auto& r : all) need(r.size() == expected.size(), "column count");
    return all;
}

struct Manifest {
    std::string tenant;
    int64_t sequence;
    int64_t rows;
    std::string sha256;
};

static Manifest fixture_manifest(const std::string& tenant, int64_t seq, const std::string& payload) {
    auto lines = parse_csv_strict(payload);
    return {tenant, seq, static_cast<int64_t>(lines.size()) - 1, lab::sha256_hex(payload)};
}

static void setup(lab::SqliteDb& db) {
    db.exec_script(
        "CREATE TABLE batch(tenant TEXT, seq INTEGER, digest TEXT, PRIMARY KEY(tenant, seq));"
        "CREATE TABLE ticket(tenant TEXT, term TEXT, id TEXT, rev INTEGER, team TEXT, PRIMARY KEY(tenant, term, id));"
        "CREATE TABLE config(tenant TEXT PRIMARY KEY, mode TEXT, generation INTEGER);"
        "INSERT INTO config VALUES ('east','manual',0), ('west','manual',0);");
}

static std::map<std::string, int> ingest(lab::SqliteDb& db, const std::string& scope, const Manifest& m, const std::string& payload) {
    static const std::regex re_term("^[0-9]{4}[AB]$");
    static const std::regex re_tkt("^[0-9]{3}$");
    static const std::regex re_rev("^[1-9][0-9]{0,8}$");
    static const std::set<std::string> valid_teams{"registrar", "finance", "advising"};

    need((scope == "east" || scope == "west") && scope == m.tenant, "scope");
    need(m.sequence > 0, "sequence");
    std::string dg = lab::sha256_hex(payload);
    need(dg == m.sha256, "checksum");
    auto rows = parse_table(payload, {"tenant", "term", "ticket", "revision", "action", "team"});
    need(static_cast<int64_t>(rows.size()) == m.rows, "row count");

    std::map<std::string, int> counts;
    db.exec("BEGIN IMMEDIATE");
    try {
        auto existing = db.query_one("SELECT digest FROM batch WHERE tenant=? AND seq=?", {scope, m.sequence});
        if (existing) {
            need(lab::as_str((*existing)[0]) == dg, "changed batch");
            db.exec("COMMIT");
            return {{"replayed_batch", 1}};
        }
        auto last_row = db.query_one("SELECT coalesce(max(seq),0) FROM batch WHERE tenant=?", {scope});
        need(m.sequence == lab::as_int((*last_row)[0]) + 1, "gap");

        for (const auto& r : rows) {
            const auto &tenant = r[0], &term = r[1], &ticket = r[2], &revision = r[3], &action = r[4], &team = r[5];
            need(tenant == scope, "foreign row");
            need(std::regex_match(term, re_term) && std::regex_match(ticket, re_tkt), "identity");
            need(std::regex_match(revision, re_rev), "revision");
            need((action == "delete" && team.empty()) || (action == "upsert" && valid_teams.contains(team)), "action");
            int64_t rev = std::stoll(revision);
            auto old = db.query_one("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?", {tenant, term, ticket});
            if (old && rev < lab::as_int((*old)[0])) {
                counts["stale"]++;
                continue;
            }
            if (old && rev == lab::as_int((*old)[0])) {
                std::string old_team = lab::is_null((*old)[1]) ? "" : lab::as_str((*old)[1]);
                need(old_team == team, "revision conflict");
                counts["same_revision"]++;
                continue;
            }
            lab::SqlVal team_val = team.empty() ? lab::SqlVal(nullptr) : lab::SqlVal(team);
            db.exec(
                "INSERT INTO ticket VALUES (?,?,?,?,?) ON CONFLICT(tenant,term,id) "
                "DO UPDATE SET rev=excluded.rev,team=excluded.team",
                {tenant, term, ticket, rev, team_val});
            counts["applied"]++;
        }
        db.exec("INSERT INTO batch VALUES (?,?,?)", {scope, m.sequence, dg});
        db.exec("COMMIT");
        return counts;
    } catch (...) {
        try { db.exec("ROLLBACK"); } catch (...) {}
        throw;
    }
}

static std::optional<std::pair<int64_t, std::optional<std::string>>> read_ticket(
    lab::SqliteDb& db, const std::string& scope, const std::string& tenant, const std::string& term, const std::string& ticket) {
    need((scope == "east" || scope == "west") && scope == tenant, "scope");
    auto r = db.query_one("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?", {scope, term, ticket});
    if (!r) return std::nullopt;
    std::optional<std::string> team;
    if (!lab::is_null((*r)[1])) team = lab::as_str((*r)[1]);
    return std::pair{lab::as_int((*r)[0]), team};
}

static void switch_mode(lab::SqliteDb& db, const std::string& scope, int64_t expected, const std::string& mode) {
    need(mode == "manual" || mode == "shadow", "mode");
    int64_t n = db.exec("UPDATE config SET mode=?,generation=generation+1 WHERE tenant=? AND generation=?",
                        {mode, scope, expected});
    need(n == 1, "stale change");
}

static std::string route(lab::SqliteDb& db, const std::string& tenant, const std::string& term, const std::string& ticket) {
    auto m = db.query_one("SELECT mode FROM config WHERE tenant=?", {tenant});
    need(m.has_value(), "scope");
    auto row = read_ticket(db, tenant, tenant, term, ticket);
    if (!row || !row->second.has_value()) return "unavailable";
    return lab::as_str((*m)[0]) == "manual" ? "manual queue" : "shadow only";
}

struct Frac {
    int64_t n, d;
    Frac(int64_t num, int64_t den = 1) {
        if (den < 0) { num = -num; den = -den; }
        int64_t g = std::gcd(num < 0 ? -num : num, den);
        n = num / g;
        d = den / g;
    }
    Frac operator-(const Frac& o) const { return {n * o.d - o.n * d, d * o.d}; }
    bool operator<(const Frac& o) const { return n * o.d < o.n * d; }
    double pct() const { return std::round(static_cast<double>(n) / static_cast<double>(d) * 10000.0) / 100.0; }
};

static lab::JsonObject score(const std::string& payload) {
    static const std::regex re_cnt("^[0-9]{1,9}$");
    std::map<std::string, std::array<int64_t, 4>> cells;
    std::set<std::string> required{"day:existing", "day:assisted", "night:existing", "night:assisted"};
    for (const auto& r : parse_table(payload, {"shift", "arm", "eligible", "opened", "good", "unknown"})) {
        std::string key = r[0] + ":" + r[1];
        need(required.contains(key) && !cells.contains(key), "cohort identity");
        for (int i = 2; i < 6; ++i) need(std::regex_match(r[i], re_cnt), "counts");
        int64_t n = std::stoll(r[2]), opened = std::stoll(r[3]), good = std::stoll(r[4]), unk = std::stoll(r[5]);
        need(n > 0 && opened <= n && good + unk <= n && (r[1] != "existing" || opened == 0), "denominator");
        cells[key] = {n, opened, good, unk};
    }
    need(cells.size() == 4, "missing cohort");
    for (const std::string& arm : {"existing", "assisted"}) {
        auto d = cells["day:" + arm], ni = cells["night:" + arm];
        cells["all:" + arm] = {d[0] + ni[0], d[1] + ni[1], d[2] + ni[2], d[3] + ni[3]};
    }
    lab::JsonObject output;
    lab::JsonArray reasons;
    for (const std::string& shift : {"day", "night", "all"}) {
        auto ex = cells[shift + ":existing"], as = cells[shift + ":assisted"];
        Frac low = Frac(as[2], as[0]) - Frac(ex[2] + ex[3], ex[0]);
        Frac high = Frac(as[2] + as[3], as[0]) - Frac(ex[2], ex[0]);
        Frac thresh(shift == "all" ? 5 : -3, 100);
        if (high < thresh) reasons.emplace_back(shift + " fails even in the best case");
        else if (low < thresh) reasons.emplace_back(shift + " has unresolved outcomes spanning the threshold");
        output[shift] = lab::JsonObject{
            {"existing", lab::JsonArray{ex[0], ex[1], ex[2], ex[3]}},
            {"assisted", lab::JsonArray{as[0], as[1], as[2], as[3]}},
            {"reach_pct", Frac(as[1], as[0]).pct()},
            {"delta_pp", lab::JsonArray{low.pct(), high.pct()}},
        };
    }
    return {
        {"recommendation", reasons.empty() ? "REVIEW ONLY" : "HOLD"},
        {"reasons", reasons},
        {"columns", lab::JsonArray{"eligible", "opened", "good", "unknown"}},
        {"cohorts", output},
    };
}

static std::vector<lab::SqlRow> db_state(lab::SqliteDb& db) {
    std::vector<lab::SqlRow> out;
    for (const char* t : {"batch", "ticket", "config"}) {
        auto r = db.query(std::string("SELECT * FROM ") + t + " ORDER BY rowid");
        out.insert(out.end(), r.begin(), r.end());
    }
    return out;
}

static void exercise(const fs::path& out) {
    fs::path data = fs::exists("28-fde/fixtures/manifests.json") ? fs::path("28-fde/fixtures") : fs::path("../fixtures");
    auto manifests = lab::parse_json(read_bytes(data / "manifests.json")).as_object();
    auto to_m = [&](const std::string& name) -> Manifest {
        const auto& o = manifests.at(name).as_object();
        return {o.at("tenant").as_str(), o.at("sequence").as_int(), o.at("rows").as_int(), o.at("sha256").as_str()};
    };
    Manifest m1 = to_m("east-1.csv"), mw = to_m("west-1.csv"), m2 = to_m("east-2.csv");
    std::string east = read_bytes(data / "east-1.csv");
    std::string west = read_bytes(data / "west-1.csv");
    std::string second = read_bytes(data / "east-2.csv");
    std::string cohort = read_bytes(data / "cohorts.csv");

    fs::path dbpath = out / "site.db";
    lab::JsonArray events;
    lab::JsonObject outcome;
    {
        auto db = lab::SqliteDb::open(dbpath.string());
        setup(db);
        auto reject = [&](const std::string& reason, auto fn) {
            auto before = db_state(db);
            bool caught = false;
            try { fn(); } catch (const Rejected& e) {
                check(e.what() == reason, std::string("unexpected rejection: ") + e.what());
                caught = true;
            }
            check(caught, "accepted invalid input: " + reason);
            check(before == db_state(db), "rejection changed local state");
            events.push_back(lab::JsonObject{{"rejected", reason}, {"state_unchanged", true}});
        };

        reject("gap", [&]() { ingest(db, "east", m2, second); });
        reject("checksum", [&]() { ingest(db, "east", m1, east.substr(0, east.size() - 12)); });
        Manifest m1_bad = m1;
        m1_bad.rows = 3;
        reject("row count", [&]() { ingest(db, "east", m1_bad, east); });
        reject("scope", [&]() { ingest(db, "west", m1, east); });

        check(ingest(db, "east", m1, east) == std::map<std::string, int>{{"applied", 2}}, "east init");
        check(ingest(db, "west", mw, west) == std::map<std::string, int>{{"applied", 2}}, "west init");
        reject("scope", [&]() { read_ticket(db, "east", "west", "2026B", "007"); });
        auto wt = read_ticket(db, "west", "west", "2026B", "007");
        check(wt && wt->first == 1 && wt->second == "finance", "wrong tenant");

        std::string altered = east;
        altered.replace(altered.find("registrar"), 9, "advising");
        reject("changed batch", [&]() { ingest(db, "east", fixture_manifest("east", 1, altered), altered); });

        for (const auto& [reason, suffix] : std::vector<std::pair<std::string, std::string>>{
                 {"foreign row", "west,2026B,111,1,upsert,finance\n"},
                 {"revision conflict", "east,2026B,008,2,upsert,finance\n"},
                 {"action", "east,2026B,007,6,delete,finance\n"},
             }) {
            std::string broken = second + suffix;
            reject(reason, [&]() { ingest(db, "east", fixture_manifest("east", 2, broken), broken); });
        }

        switch_mode(db, "east", 0, "shadow");
        check(route(db, "east", "2026B", "008") == "shadow only", "shadow switch");
        auto res = ingest(db, "east", m2, second);
        check(res["applied"] == 2 && res["stale"] == 1 && res["same_revision"] == 1, "ordering");
        check(ingest(db, "east", m2, second)["replayed_batch"] == 1, "replay");

        size_t pos1 = cohort.rfind('\n');
        size_t pos2 = cohort.rfind('\n', pos1 - 1);
        reject("missing cohort", [&]() { score(cohort.substr(0, pos2)); });
        std::string bad_den = cohort;
        bad_den.replace(bad_den.find("60,18,28,0"), 10, "60,18,28,55");
        reject("denominator", [&]() { score(bad_den); });

        std::string approve = cohort;
        approve.replace(approve.find("60,18,28,0"), 10, "60,18,40,0");
        check(score(approve).at("recommendation").as_str() == "REVIEW ONLY", "review");

        std::string unclear = cohort;
        unclear.replace(unclear.find("60,18,28,0"), 10, "60,18,28,12");
        check(score(unclear).at("reasons").as_array()[0].as_str() == "night has unresolved outcomes spanning the threshold", "unclear");

        outcome = score(cohort);
        check(outcome.at("reasons").as_array()[0].as_str() == "night fails even in the best case", "night regression");

        switch_mode(db, "east", 1, "manual");
        reject("stale change", [&]() { switch_mode(db, "east", 1, "shadow"); });
    }

    {
        auto ro = lab::SqliteDb::open_readonly("file:" + fs::canonical(dbpath).string());
        auto et = read_ticket(ro, "east", "east", "2026B", "007");
        check(et && et->first == 5 && !et->second.has_value(), "deletion lost");
        auto wt = read_ticket(ro, "west", "west", "2026B", "007");
        check(wt && wt->first == 1 && wt->second == "finance", "tenant changed");
        check(route(ro, "east", "2026B", "007") == "unavailable", "deleted returned");
        check(route(ro, "east", "2026B", "008") == "manual queue", "fallback failed");
        auto cfgs = ro.query("SELECT tenant,mode,generation FROM config ORDER BY tenant");
        check(cfgs.size() == 2 && lab::as_str(cfgs[0][1]) == "manual" && lab::as_int(cfgs[0][2]) == 2 &&
                  lab::as_str(cfgs[1][1]) == "manual" && lab::as_int(cfgs[1][2]) == 0,
              "unexpected rollout");
    }

    std::cout << "FDE exercise passed. Expected expansion decision: " << outcome.at("recommendation").as_str() << "\n";
    std::cout << "Rejected and verified unchanged: " << events.size() << "\n";
    for (const auto& [shift, row] : outcome.at("cohorts").as_object()) {
        std::cout << shift << " reach % " << row.as_object().at("reach_pct").as_double()
                  << " change in percentage points " << row.as_object().at("delta_pp").dump(-1) << "\n";
    }
}

int main() {
    fs::path tmp = fs::temp_directory_path() / ("cpp-fde-" + std::to_string(::getpid()));
    fs::remove_all(tmp);
    fs::create_directories(tmp);
    try {
        exercise(tmp);
    } catch (...) {
        fs::remove_all(tmp);
        throw;
    }
    fs::remove_all(tmp);
    return 0;
}
