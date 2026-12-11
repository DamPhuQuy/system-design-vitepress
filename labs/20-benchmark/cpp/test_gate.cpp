#include "gate.hpp"

#include <filesystem>
#include <fstream>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;

static lab::JsonVal make_report(const std::vector<double>& p95_changes, const std::vector<double>& tp_losses, bool correct = true) {
    lab::JsonArray pairs;
    std::string hex_a(64, 'a');
    for (size_t i = 0; i < p95_changes.size(); ++i) {
        double scan_p95 = 100.0, scan_rate = 1000.0;
        pairs.push_back(lab::JsonObject{
            {"pair", static_cast<int64_t>(i + 1)},
            {"correct", correct},
            {"scan", lab::JsonObject{
                {"arm", "scan"}, {"queries", int64_t(100)}, {"result_digest", hex_a},
                {"p95_us", scan_p95}, {"throughput_per_s", scan_rate},
            }},
            {"indexed", lab::JsonObject{
                {"arm", "indexed"}, {"queries", int64_t(100)}, {"result_digest", hex_a},
                {"p95_us", scan_p95 * (1.0 + p95_changes[i] / 100.0)},
                {"throughput_per_s", scan_rate * (1.0 - tp_losses[i] / 100.0)},
            }},
        });
    }
    return lab::JsonObject{
        {"format_version", int64_t(1)},
        {"pairs", std::move(pairs)},
        {"settings", lab::JsonObject{
            {"pairs", static_cast<int64_t>(p95_changes.size())},
            {"queries_per_run", int64_t(100)},
            {"correctness_checked", true},
        }},
    };
}

static void check(bool ok, const char* msg) {
    if (!ok) throw std::runtime_error(msg);
}

int main() {
    std::vector<double> z6(6, 0.0);
    {
        auto d = make_report(z6, z6);
        d.as_object()["settings"].as_object()["correctness_checked"] = false;
        check(benchgate::evaluate(d).status == "INCONCLUSIVE", "unchecked passed");
        d.as_object().erase("settings");
        check(benchgate::evaluate(d).status == "INCONCLUSIVE", "missing settings passed");

        std::vector<std::pair<std::string, lab::JsonVal>> bads{
            {"result_digest", "unknown"},
            {"p95_us", true},
            {"throughput_per_s", "100"},
            {"p95_us", std::numeric_limits<double>::infinity()},
            {"p95_us", std::numeric_limits<double>::quiet_NaN()},
            {"arm", "swapped"},
        };
        for (const auto& [field, val] : bads) {
            auto r = make_report(z6, z6);
            auto& p0 = r.as_object()["pairs"].as_array()[0].as_object();
            p0["scan"].as_object()[field] = val;
            p0["indexed"].as_object()[field] = val;
            check(benchgate::evaluate(r).status == "INCONCLUSIVE", "bad field passed");
        }
    }
    check(benchgate::evaluate(make_report(z6, std::vector<double>(6, 10.0))).status == "REGRESSION", "tp loss");
    {
        auto r = make_report(z6, z6);
        r.as_object()["pairs"].as_array()[0].as_object()["pair"] = int64_t(2);
        check(benchgate::evaluate(r).status == "INCONCLUSIVE", "dup pair");
    }
    {
        fs::path sample = fs::path("20-benchmark/sample.json");
        if (!fs::exists(sample)) sample = fs::path("../sample.json");
        std::ifstream ifs(sample);
        std::string raw((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());
        auto data = lab::parse_json(raw);
        check(benchgate::evaluate(data).status == "PASS", "sample.json failed");
        auto& scan = data.as_object()["pairs"].as_array()[0].as_object()["scan"].as_object();
        scan["result_digest"] = std::string(64, '0');
        check(benchgate::evaluate(data).status == "REGRESSION", "digest mismatch");
        scan["queries"] = int64_t(0);
        check(benchgate::evaluate(data).status == "INCONCLUSIVE", "zero queries");
    }
    check(benchgate::evaluate(make_report({0, 1, 0, -1, 1, 0}, {0, 1, -1, 0, 1, 0})).status == "PASS", "pass");
    check(benchgate::evaluate(make_report({9, 10, 11, 10, 9, 10}, z6)).status == "REGRESSION", "reg");
    check(benchgate::evaluate(make_report({0, 2, 4, 6, 8, 10}, z6)).status == "INCONCLUSIVE", "inc");
    check(benchgate::evaluate(make_report(z6, z6, false)).status == "REGRESSION", "correct=false");
    check(benchgate::evaluate(make_report({0, 0, 0, 0}, {0, 0, 0, 0})).status == "INCONCLUSIVE", "too few");
    std::cout << "Ran 9 C++ gate tests: OK\n";
    return 0;
}
