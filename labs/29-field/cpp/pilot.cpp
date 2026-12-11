#include "sqlite_db.hpp"

#include <algorithm>
#include <array>
#include <iomanip>
#include <iostream>
#include <map>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

struct Event {
    std::string site;
    int64_t slot;
    int64_t flag;
    int64_t received;
};

static void require(bool ok, const std::string& msg) {
    if (!ok) throw std::invalid_argument(msg);
}

static std::string load(lab::SqliteDb& db, const std::string& scope, const Event& ev) {
    require(ev.site == scope, "wrong site");
    require(ev.flag == 0 || ev.flag == 1, "unknown label");
    auto sched = db.query_one("SELECT due FROM expected WHERE site=? AND slot=?", {ev.site, ev.slot});
    require(sched.has_value(), "unscheduled");
    require(ev.received >= lab::as_int((*sched)[0]), "invalid clock");

    db.exec("BEGIN");
    try {
        int64_t inserted = db.exec("INSERT INTO observed VALUES(?,?,?,?) ON CONFLICT(site,slot) DO NOTHING",
                                   {ev.site, ev.slot, ev.flag, ev.received});
        if (!inserted) {
            auto prior = db.query_one("SELECT flag FROM observed WHERE site=? AND slot=?", {ev.site, ev.slot});
            require(prior && lab::as_int((*prior)[0]) == ev.flag, "conflicting replay");
        }
        db.exec("COMMIT");
        return inserted ? "new" : "duplicate";
    } catch (...) {
        try { db.exec("ROLLBACK"); } catch (...) {}
        throw;
    }
}

struct Counts {
    int expected = 0, issues = 0, missing = 0, late = 0, timely = 0, alerts = 0, useful = 0;
};

static Counts measure(lab::SqliteDb& db, const std::string& site) {
    Counts c;
    for (const auto& r : db.query(
             "SELECT e.truth, o.flag, o.first_seen-e.due "
             "FROM expected e LEFT JOIN observed o USING(site,slot) WHERE e.site=?",
             {site})) {
        int truth = static_cast<int>(lab::as_int(r[0]));
        c.expected++;
        c.issues += truth;
        if (lab::is_null(r[2])) {
            c.missing++;
        } else if (lab::as_int(r[2]) > 60) {
            c.late++;
        } else {
            int flag = static_cast<int>(lab::as_int(r[1]));
            c.timely++;
            c.alerts += flag;
            c.useful += truth * flag;
        }
    }
    return c;
}

static std::string ratio(int n, int d) {
    if (d == 0) return "undefined";
    std::ostringstream oss;
    oss << n << "/" << d << " = " << std::fixed << std::setprecision(1) << (100.0 * n / d) << "%";
    return oss.str();
}

static void report(const std::string& site, const Counts& c) {
    std::cout << site << " timely " << ratio(c.timely, c.expected)
              << " late " << c.late << " missing " << c.missing
              << " precision " << ratio(c.useful, c.alerts)
              << " workflow recall " << ratio(c.useful, c.issues) << "\n";
}

int main(int argc, char** argv) {
    if (argc != 2) throw std::runtime_error("usage: pilot <normal|link|drift>");
    std::string mode = argv[1];
    if (mode != "normal" && mode != "link" && mode != "drift") throw std::runtime_error("bad mode");

    auto db = lab::SqliteDb::open(":memory:");
    db.exec_script(
        "CREATE TABLE expected(site TEXT, slot INTEGER, due INTEGER, truth INTEGER, PRIMARY KEY(site,slot));"
        "CREATE TABLE observed(site TEXT, slot INTEGER, flag INTEGER, first_seen INTEGER, PRIMARY KEY(site,slot));");

    std::vector<Event> events;
    for (const std::string& site : {"A", "B"}) {
        for (int64_t i = 0; i < 100; ++i) {
            int64_t due = 120 * i;
            int64_t issue = (i % 10 == 0) ? 1 : 0;
            int64_t flag = (mode != "drift" || site == "A") ? issue : ((i % 10 == 1) ? 1 : 0);
            db.exec("INSERT INTO expected VALUES(?,?,?,?)", {site, i, due, issue});
            int64_t delay = 10;
            if (mode == "link" && site == "B") {
                if (i >= 30 && i < 35) continue;
                if (i >= 10 && i < 30) delay += (30 - i) * 120;
            }
            events.push_back({site, i, flag, due + delay});
            if (i % 5 == 0) events.push_back({site, i, flag, due + delay + 1});
        }
    }
    std::stable_sort(events.begin(), events.end(), [](const Event& a, const Event& b) {
        return a.received < b.received;
    });
    std::map<std::string, int> cnt;
    for (const auto& e : events) cnt[load(db, e.site, e)]++;
    std::cout << mode << " new=" << cnt["new"] << " duplicate=" << cnt["duplicate"] << "\n";

    Counts totals;
    for (const std::string& site : {"A", "B"}) {
        auto c = measure(db, site);
        report(site, c);
        totals.expected += c.expected;
        totals.issues += c.issues;
        totals.missing += c.missing;
        totals.late += c.late;
        totals.timely += c.timely;
        totals.alerts += c.alerts;
        totals.useful += c.useful;
    }
    report("fleet", totals);
    if (totals.expected != 200 || cnt["new"] != totals.timely + totals.late) {
        throw std::runtime_error("count mismatch");
    }
    std::map<std::string, std::array<int, 4>> exp{
        {"normal", {200, 0, 0, 20}},
        {"link", {175, 20, 5, 17}},
        {"drift", {200, 0, 0, 10}},
    };
    if ((std::array<int, 4>{totals.timely, totals.late, totals.missing, totals.useful}) != exp.at(mode)) {
        throw std::runtime_error("unexpected outcomes");
    }

    auto before = db.query("SELECT * FROM observed ORDER BY site,slot");
    struct Bad { std::string scope; Event ev; std::string reason; };
    for (const auto& tc : std::vector<Bad>{
             {"B", {"A", 0, 1, 12}, "wrong site"},
             {"A", {"A", 0, 0, 12}, "conflicting replay"},
             {"A", {"A", 100, 1, 13000}, "unscheduled"},
             {"A", {"A", 2, 1, 1}, "invalid clock"},
             {"A", {"A", 3, 3, 370}, "unknown label"},
         }) {
        bool caught = false;
        try { load(db, tc.scope, tc.ev); } catch (const std::invalid_argument& e) {
            if (e.what() == tc.reason) caught = true;
        }
        if (!caught) throw std::runtime_error("wrong rejection for " + tc.reason);
    }
    if (before != db.query("SELECT * FROM observed ORDER BY site,slot")) {
        throw std::runtime_error("bad request changed state");
    }
    std::cout << "five rejection checks passed\n";
    return 0;
}
