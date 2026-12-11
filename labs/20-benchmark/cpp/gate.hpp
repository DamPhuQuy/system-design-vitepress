#pragma once

#include "json.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <cmath>
#include <map>
#include <optional>
#include <string>
#include <vector>

namespace benchgate {

constexpr std::array<double, 31> T95 = {
    0.0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
    2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080,
    2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042,
};
constexpr int MIN_PAIRS = 5;
constexpr double MAX_P95_REGRESSION_PERCENT = 5.0;
constexpr double MAX_THROUGHPUT_LOSS_PERCENT = 5.0;

struct Interval {
    double mean;
    double low;
    double high;
};

struct Decision {
    std::string status;
    std::string reason;
    std::map<std::string, Interval> intervals;
};

inline std::optional<Interval> mean_interval(const std::vector<double>& values) {
    int n = static_cast<int>(values.size());
    if (n < MIN_PAIRS) return std::nullopt;
    double sum = 0.0;
    for (double v : values) sum += v;
    double mean = sum / n;
    double sq = 0.0;
    for (double v : values) sq += (v - mean) * (v - mean);
    double sd = std::sqrt(sq / (n - 1));
    double crit = (n - 1 < static_cast<int>(T95.size())) ? T95[n - 1] : 1.96;
    double hw = crit * sd / std::sqrt(static_cast<double>(n));
    return Interval{mean, mean - hw, mean + hw};
}

inline bool is_hex64(const std::string& s) {
    if (s.size() != 64) return false;
    return std::all_of(s.begin(), s.end(), [](unsigned char c) {
        return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
    });
}

inline Decision evaluate(const lab::JsonVal& report) {
    if (!report.is_object()) return {"INCONCLUSIVE", "Expected a report object.", {}};
    const auto& rep = report.as_object();
    if (!rep.contains("pairs") || !rep.at("pairs").is_array() || rep.at("pairs").as_array().empty()) {
        return {"INCONCLUSIVE", "No paired runs are present.", {}};
    }
    const auto& pairs = rep.at("pairs").as_array();
    for (const auto& p : pairs) {
        if (!p.is_object()) return {"INCONCLUSIVE", "Invalid pair.", {}};
    }
    for (const auto& p : pairs) {
        const auto& po = p.as_object();
        if (po.contains("correct") && po.at("correct").is_bool() && !po.at("correct").as_bool()) {
            return {"REGRESSION", "Reported correctness failure.", {}};
        }
    }
    for (const auto& p : pairs) {
        const auto& po = p.as_object();
        if (!po.contains("correct") || !po.at("correct").is_bool() || !po.at("correct").as_bool()) {
            return {"INCONCLUSIVE", "Missing correctness evidence.", {}};
        }
    }
    std::vector<int64_t> ids;
    for (const auto& p : pairs) {
        const auto& po = p.as_object();
        if (!po.contains("pair") || !po.at("pair").is_int()) {
            return {"INCONCLUSIVE", "Missing or duplicate pair number.", {}};
        }
        ids.push_back(po.at("pair").as_int());
    }
    std::sort(ids.begin(), ids.end());
    for (size_t i = 0; i < ids.size(); ++i) {
        if (ids[i] != static_cast<int64_t>(i + 1)) {
            return {"INCONCLUSIVE", "Missing or duplicate pair number.", {}};
        }
    }
    if (!rep.contains("format_version") || !rep.at("format_version").is_int() || rep.at("format_version").as_int() != 1) {
        return {"INCONCLUSIVE", "Unsupported report format.", {}};
    }
    if (!rep.contains("settings") || !rep.at("settings").is_object()) {
        return {"INCONCLUSIVE", "Missing settings.", {}};
    }
    const auto& settings = rep.at("settings").as_object();
    if (!settings.contains("correctness_checked") || !settings.at("correctness_checked").is_bool() ||
        !settings.at("correctness_checked").as_bool()) {
        return {"INCONCLUSIVE", "Missing confirmation of correctness checks.", {}};
    }
    if (!settings.contains("pairs") || !settings.at("pairs").is_int() ||
        settings.at("pairs").as_int() != static_cast<int64_t>(pairs.size())) {
        return {"INCONCLUSIVE", "Incomplete report.", {}};
    }
    if (!settings.contains("queries_per_run") || !settings.at("queries_per_run").is_int() ||
        settings.at("queries_per_run").as_int() < 1) {
        return {"INCONCLUSIVE", "Incomplete sample.", {}};
    }
    int64_t n = settings.at("queries_per_run").as_int();

    std::vector<double> p95_change, tp_loss;
    for (const auto& p : pairs) {
        const auto& po = p.as_object();
        if (!po.contains("scan") || !po.at("scan").is_object() ||
            !po.contains("indexed") || !po.at("indexed").is_object()) {
            return {"INCONCLUSIVE", "Missing arm.", {}};
        }
        const auto& a = po.at("scan").as_object();
        const auto& b = po.at("indexed").as_object();
        if (!a.contains("queries") || !a.at("queries").is_int() || a.at("queries").as_int() != n ||
            !b.contains("queries") || !b.at("queries").is_int() || b.at("queries").as_int() != n) {
            return {"INCONCLUSIVE", "Incomplete sample.", {}};
        }
        for (const auto& [label, arm] : std::vector<std::pair<std::string, const lab::JsonObject*>>{
                 {"scan", &a}, {"indexed", &b}}) {
            if (!arm->contains("arm") || !arm->at("arm").is_str() || arm->at("arm").as_str() != label) {
                return {"INCONCLUSIVE", "Arm label mismatch.", {}};
            }
            if (!arm->contains("result_digest") || !arm->at("result_digest").is_str() ||
                !is_hex64(arm->at("result_digest").as_str())) {
                return {"INCONCLUSIVE", "Invalid result digest.", {}};
            }
            if (!arm->contains("p95_us") || !arm->at("p95_us").is_number() ||
                !arm->contains("throughput_per_s") || !arm->at("throughput_per_s").is_number()) {
                return {"INCONCLUSIVE", "Expected numeric measurements.", {}};
            }
        }
        if (a.at("result_digest").as_str() != b.at("result_digest").as_str()) {
            return {"REGRESSION", "The correctness oracle failed in at least one pair.", {}};
        }
        double ap = a.at("p95_us").as_double(), bp = b.at("p95_us").as_double();
        double ar = a.at("throughput_per_s").as_double(), br = b.at("throughput_per_s").as_double();
        if (!(std::isfinite(ap) && ap > 0 && std::isfinite(bp) && bp > 0 &&
              std::isfinite(ar) && ar > 0 && std::isfinite(br) && br > 0)) {
            return {"INCONCLUSIVE", "Invalid or missing measurements.", {}};
        }
        double dp = 100.0 * (bp - ap) / ap;
        double dt = 100.0 * (ar - br) / ar;
        if (!std::isfinite(dp) || !std::isfinite(dt)) {
            return {"INCONCLUSIVE", "Nonfinite paired change.", {}};
        }
        p95_change.push_back(dp);
        tp_loss.push_back(dt);
    }

    if (static_cast<int>(pairs.size()) < MIN_PAIRS) {
        return {"INCONCLUSIVE", "Need at least 5 independent pairs.", {}};
    }
    Interval p95_ci = *mean_interval(p95_change);
    Interval tp_ci = *mean_interval(tp_loss);
    std::map<std::string, Interval> ivs{{"p95_change_percent", p95_ci}, {"throughput_loss_percent", tp_ci}};
    if (p95_ci.low > MAX_P95_REGRESSION_PERCENT || tp_ci.low > MAX_THROUGHPUT_LOSS_PERCENT) {
        return {"REGRESSION", "At least one interval is wholly beyond its adverse-change margin.", ivs};
    }
    if (p95_ci.high <= MAX_P95_REGRESSION_PERCENT && tp_ci.high <= MAX_THROUGHPUT_LOSS_PERCENT) {
        return {"PASS", "Both upper confidence bounds meet their non-inferiority margins.", ivs};
    }
    return {"INCONCLUSIVE", "At least one interval crosses its non-inferiority margin.", ivs};
}

}  // namespace benchgate
