#include "json.hpp"

#include <algorithm>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>
#include <optional>
#include <stdexcept>
#include <string>
#include <tuple>
#include <vector>

namespace fs = std::filesystem;
constexpr double THRESHOLD = 14.4;

struct LedgerRow {
    int minute;
    std::string site;
    std::string revision;
    int due;
    int bad;
    int cumulative_due;
    int cumulative_bad;
};

struct VisibleRow {
    int minute;
    std::string site;
    std::string revision;
    int checkpoint_age_s;
    int cumulative_due;
    int cumulative_bad;
    int unverified_slots;
    std::optional<double> exact_5m_burn;
    std::optional<double> exact_1h_burn;
    bool evidence_missing;
    std::string decision;
};

struct ChangeRow {
    int minute;
    std::string site;
    std::string decision;
};

static std::optional<double> burn(const std::vector<std::optional<int>>& counts, size_t window) {
    if (counts.size() < window) return std::nullopt;
    int sum = 0;
    for (size_t i = counts.size() - window; i < counts.size(); ++i) {
        if (!counts[i].has_value()) return std::nullopt;
        sum += *counts[i];
    }
    return static_cast<double>(sum) / (1000.0 * static_cast<double>(window)) / 0.001;
}

static std::tuple<std::vector<LedgerRow>, std::vector<VisibleRow>, std::vector<ChangeRow>> replay(const std::string& action) {
    if (action != "rollback" && action != "wait") throw std::invalid_argument(action);
    std::vector<LedgerRow> ledger;
    std::vector<VisibleRow> visible;
    std::vector<ChangeRow> changes;
    for (const std::string& site : {"A", "B"}) {
        std::vector<std::optional<int>> history;
        int total_bad = 0, verified = 0, checkpoint = 0, streak = 0;
        std::string previous = "observe";
        bool withdrawn = false;
        for (int t = 1; t <= 75; ++t) {
            bool candidate = (site == "B" && t >= 61 && !withdrawn);
            std::string rev = candidate ? "r2" : "r1";
            int bad = candidate ? 200 : 0;
            total_bad += bad;
            ledger.push_back({t, site, rev, 1000, bad, 1000 * t, total_bad});
            bool reporting = !(site == "B" && t >= 66 && t <= 68);
            if (reporting) {
                history.clear();
                for (const auto& r : ledger) {
                    if (r.site == site) history.push_back(r.bad);
                }
                checkpoint = t;
                verified = total_bad;
            } else {
                history.push_back(std::nullopt);
            }
            int age = (t - checkpoint) * 60;
            int unknown = (t - checkpoint) * 1000;
            auto sb = burn(history, 5), lb = burn(history, 60);
            bool fast = sb.has_value() && lb.has_value() && std::min(*sb, *lb) > THRESHOLD;
            streak = (reporting && bad == 0 && !candidate) ? streak + 1 : 0;
            std::string dec = "observe";
            if (site == "B" && t >= 61) {
                if (unknown > 0) dec = "hold, verify independently";
                else if (fast && !withdrawn && action == "rollback") {
                    dec = "withdraw r2 after this minute";
                    withdrawn = true;
                } else if (fast && !withdrawn) dec = "page, no intervention in control";
                else if (!withdrawn) dec = "investigate canary";
                else if (streak >= 5) dec = "service recovered, hold release";
                else dec = "verify recovery";
            }
            visible.push_back({t, site, rev, age, 1000 * checkpoint, verified, unknown, sb, lb, age > 90, dec});
            if (dec != previous) changes.push_back({t, site, dec});
            previous = dec;
        }
    }
    auto by_ms = [](const auto& x, const auto& y) {
        return x.minute != y.minute ? x.minute < y.minute : x.site < y.site;
    };
    std::sort(ledger.begin(), ledger.end(), by_ms);
    std::sort(visible.begin(), visible.end(), by_ms);
    std::sort(changes.begin(), changes.end(), by_ms);
    return {ledger, visible, changes};
}

static lab::JsonObject summary(const std::vector<LedgerRow>& ledger) {
    LedgerRow last{};
    for (const auto& r : ledger) if (r.site == "B") last = r;
    return {
        {"site", "B"},
        {"eligible", static_cast<int64_t>(last.cumulative_due)},
        {"bad", static_cast<int64_t>(last.cumulative_bad)},
        {"good", static_cast<int64_t>(last.cumulative_due - last.cumulative_bad)},
        {"last_revision", last.revision},
    };
}

static void check(bool ok, const char* msg) {
    if (!ok) throw std::runtime_error(msg);
}

static void run_tests() {
    auto [audit, obs, _] = replay("rollback");
    std::map<int, VisibleRow> b;
    std::vector<VisibleRow> a;
    for (const auto& r : obs) {
        if (r.site == "B") b[r.minute] = r;
        else a.push_back(r);
    }
    check(*b[64].exact_1h_burn < THRESHOLD, "b64");
    check(std::abs(*b[65].exact_1h_burn - 1000.0 / 60.0) < 1e-7, "b65 1h");
    check(*b[65].exact_5m_burn == 200.0, "b65 5m");
    check(b[65].revision == "r2" && b[66].revision == "r1", "rev");

    check(!b[66].evidence_missing && b[67].evidence_missing, "missing flag");
    check(!b[68].exact_5m_burn.has_value() && b[68].unverified_slots == 3000, "b68");
    check(b[69].unverified_slots == 0 && b[69].cumulative_bad == 1000, "b69");

    check(b[72].decision == "verify recovery", "b72");
    check(b[73].decision == "service recovered, hold release", "b73");
    check(*b[73].exact_1h_burn > THRESHOLD && *b[73].exact_5m_burn == 0.0, "b73 burn");

    check(summary(audit).at("bad").as_int() == 1000, "rollback bad");
    check(summary(std::get<0>(replay("wait"))).at("bad").as_int() == 3000, "wait bad");
    for (const auto& r : a) check(r.cumulative_bad == 0 && r.unverified_slots == 0, "site A");
    for (const std::string& site : {"A", "B"}) {
        int sum_due = 0, sum_bad = 0;
        LedgerRow last{};
        for (const auto& r : audit) if (r.site == site) { sum_due += r.due; sum_bad += r.bad; last = r; }
        check(sum_due == last.cumulative_due && sum_bad == last.cumulative_bad, "accounting");
    }
    std::cout << "Ran 5 C++ SRE rehearsal checks: OK\n";
}

int main(int argc, char** argv) {
    bool is_test = false;
    std::string out, action = "rollback";
    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--test") is_test = true;
        else if (a == "--out" && i + 1 < argc) out = argv[++i];
        else if (a == "--action" && i + 1 < argc) action = argv[++i];
    }
    if (is_test) {
        run_tests();
        return 0;
    }
    if (out.empty()) throw std::runtime_error("pass --test or --out <dir>");
    auto [ledger, visible, changes] = replay(action);
    fs::create_directories(out);
    auto csv_cell = [](const std::string& s) {
        if (s.find_first_of(",\"\n") == std::string::npos) return s;
        std::string q = "\"";
        for (char c : s) q += (c == '"') ? "\"\"" : std::string(1, c);
        return q + "\"";
    };
    {
        std::ofstream f(fs::path(out) / "observer.csv");
        f << "minute,site,revision,checkpoint_age_s,cumulative_due,cumulative_bad,unverified_slots,exact_5m_burn,exact_1h_burn,evidence_missing,decision\n";
        for (const auto& r : visible) {
            f << r.minute << "," << r.site << "," << r.revision << "," << r.checkpoint_age_s << ","
              << r.cumulative_due << "," << r.cumulative_bad << "," << r.unverified_slots << ","
              << (r.exact_5m_burn ? std::to_string(*r.exact_5m_burn) : "") << ","
              << (r.exact_1h_burn ? std::to_string(*r.exact_1h_burn) : "") << ","
              << (r.evidence_missing ? "true" : "false") << "," << csv_cell(r.decision) << "\n";
        }
    }
    {
        std::ofstream f(fs::path(out) / "audit-after-replay.csv");
        f << "minute,site,revision,due,bad,cumulative_due,cumulative_bad\n";
        for (const auto& r : ledger) {
            f << r.minute << "," << r.site << "," << r.revision << "," << r.due << ","
              << r.bad << "," << r.cumulative_due << "," << r.cumulative_bad << "\n";
        }
    }
    {
        std::ofstream f(fs::path(out) / "timeline.csv");
        f << "minute,site,decision\n";
        for (const auto& c : changes) f << c.minute << "," << c.site << "," << csv_cell(c.decision) << "\n";
    }
    {
        std::ofstream f(fs::path(out) / "review.json");
        f << lab::JsonVal(summary(ledger)).dump(2) << "\n";
    }
    std::cout << "Read observer.csv first. Keep timeline.csv, audit-after-replay.csv and review.json closed until review.\n";
    return 0;
}
