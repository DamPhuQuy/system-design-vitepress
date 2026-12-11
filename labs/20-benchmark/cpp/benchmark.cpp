#include "json.hpp"
#include "sha256.hpp"

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <random>
#include <sstream>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>

namespace fs = std::filesystem;

static std::string pad6(int n) {
    char buf[16];
    std::snprintf(buf, sizeof(buf), "%06d", n);
    return buf;
}

static std::pair<std::vector<std::string>, std::vector<int>> make_workload(int record_count, int query_count, uint64_t seed) {
    std::mt19937_64 rng(seed);
    std::uniform_real_distribution<double> u01(0.0, 1.0);
    std::vector<std::string> records;
    records.reserve(record_count);
    for (int i = 0; i < record_count; ++i) {
        std::string p = pad6(i);
        records.push_back(p + "|Paper " + p + "|campus-" + std::to_string(i % 17));
    }
    int hot_count = std::max(1, record_count / 10);
    std::vector<int> keys;
    keys.reserve(query_count);
    for (int q = 0; q < query_count; ++q) {
        if (u01(rng) < 0.8) {
            keys.push_back(static_cast<int>(rng() % hot_count));
        } else if (u01(rng) < 0.05) {
            keys.push_back(record_count + static_cast<int>(rng() % std::max(1, record_count / 20)));
        } else {
            keys.push_back(static_cast<int>(rng() % record_count));
        }
    }
    return {records, keys};
}

static lab::JsonVal split_row(const std::string& row) {
    size_t i1 = row.find('|');
    size_t i2 = row.find('|', i1 + 1);
    return lab::JsonArray{row.substr(0, i1), row.substr(i1 + 1, i2 - i1 - 1), row.substr(i2 + 1)};
}

static lab::JsonVal scan_lookup(const std::vector<std::string>& records, int wanted) {
    for (const auto& row : records) {
        size_t i1 = row.find('|');
        if (std::stoi(row.substr(0, i1)) == wanted) return split_row(row);
    }
    return nullptr;
}

static lab::JsonVal indexed_lookup(const std::unordered_map<std::string, std::string>& index, int wanted) {
    auto it = index.find(pad6(wanted));
    if (it == index.end()) return nullptr;
    return split_row(it->second);
}

static int64_t nearest_rank(std::vector<int64_t> values, int q) {
    std::sort(values.begin(), values.end());
    size_t idx = static_cast<size_t>(std::max(0, (q * static_cast<int>(values.size()) + 99) / 100 - 1));
    return values[idx];
}

static lab::JsonObject run_arm(const std::string& arm, const std::vector<std::string>& records, const std::vector<int>& keys) {
    using clk = std::chrono::steady_clock;
    auto t0_setup = clk::now();
    std::unordered_map<std::string, std::string> index;
    if (arm == "indexed") {
        index.reserve(records.size() * 2);
        for (const auto& row : records) {
            size_t i1 = row.find('|');
            index.emplace(row.substr(0, i1), row);
        }
    }
    double setup_ms = std::chrono::duration<double, std::milli>(clk::now() - t0_setup).count();

    size_t warm = std::min<size_t>(100, keys.size());
    for (size_t i = 0; i < warm; ++i) {
        if (arm == "scan") scan_lookup(records, keys[i]);
        else indexed_lookup(index, keys[i]);
    }

    std::vector<int64_t> durations;
    durations.reserve(keys.size());
    lab::JsonArray results;
    results.reserve(keys.size());
    auto wall0 = clk::now();
    for (int k : keys) {
        auto s = clk::now();
        lab::JsonVal res = (arm == "scan") ? scan_lookup(records, k) : indexed_lookup(index, k);
        durations.push_back(std::chrono::duration_cast<std::chrono::nanoseconds>(clk::now() - s).count());
        results.push_back(std::move(res));
    }
    double wall_ms = std::max(1e-6, std::chrono::duration<double, std::milli>(clk::now() - wall0).count());
    std::string digest = lab::sha256_hex(lab::JsonVal(std::move(results)).dump(-1));
    return lab::JsonObject{
        {"arm", arm},
        {"queries", static_cast<int64_t>(keys.size())},
        {"setup_ms", setup_ms},
        {"p95_us", static_cast<double>(nearest_rank(durations, 95)) / 1000.0},
        {"throughput_per_s", static_cast<double>(keys.size()) / (wall_ms / 1000.0)},
        {"cpu_ms", wall_ms},
        {"result_digest", digest},
    };
}

static std::string run_child(const std::string& exe, const std::string& arm, int records, int queries, uint64_t seed) {
    std::string cmd = "\"" + exe + "\" --worker " + arm +
                      " --records " + std::to_string(records) +
                      " --queries " + std::to_string(queries) +
                      " --seed " + std::to_string(seed);
    FILE* pipe = ::popen(cmd.c_str(), "r");
    if (!pipe) throw std::runtime_error("popen failed");
    std::string out;
    char buf[4096];
    while (std::fgets(buf, sizeof(buf), pipe)) out += buf;
    int rc = ::pclose(pipe);
    if (rc != 0) throw std::runtime_error("worker failed");
    return out;
}

int main(int argc, char** argv) {
    int pairs = 12, queries = 3000, records = 500;
    uint64_t seed = 4817;
    std::string out_file = "results.json", worker;
    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--pairs" && i + 1 < argc) pairs = std::stoi(argv[++i]);
        else if (a == "--queries" && i + 1 < argc) queries = std::stoi(argv[++i]);
        else if (a == "--records" && i + 1 < argc) records = std::stoi(argv[++i]);
        else if (a == "--seed" && i + 1 < argc) seed = std::stoull(argv[++i]);
        else if (a == "--out" && i + 1 < argc) out_file = argv[++i];
        else if (a == "--worker" && i + 1 < argc) worker = argv[++i];
    }
    if (pairs < 1 || queries < 100 || records < 1) throw std::runtime_error("invalid args");

    if (!worker.empty()) {
        auto [recs, ks] = make_workload(records, queries, seed);
        std::cout << lab::JsonVal(run_arm(worker, recs, ks)).dump(-1) << "\n";
        return 0;
    }

    std::string exe = fs::canonical("/proc/self/exe").string();
    std::mt19937_64 rng(seed + 991);
    lab::JsonArray pair_list;
    for (int p = 0; p < pairs; ++p) {
        std::vector<std::string> order = (rng() % 2 == 0)
            ? std::vector<std::string>{"scan", "indexed"}
            : std::vector<std::string>{"indexed", "scan"};
        std::map<std::string, lab::JsonObject> arms;
        for (const auto& arm : order) {
            arms[arm] = lab::parse_json(run_child(exe, arm, records, queries, seed + p)).as_object();
        }
        if (arms["scan"].at("result_digest").as_str() != arms["indexed"].at("result_digest").as_str()) {
            throw std::runtime_error("correctness mismatch in pair " + std::to_string(p + 1));
        }
        lab::JsonArray order_json;
        for (const auto& o : order) order_json.emplace_back(o);
        pair_list.push_back(lab::JsonObject{
            {"pair", static_cast<int64_t>(p + 1)},
            {"order", order_json},
            {"scan", arms["scan"]},
            {"indexed", arms["indexed"]},
            {"correct", true},
        });
        std::cout << "pair " << (p + 1) << "/" << pairs << ": order=[" << order[0] << "," << order[1]
                  << "]; same results; p95 " << std::fixed << std::setprecision(2)
                  << arms["scan"].at("p95_us").as_double() << "->" << arms["indexed"].at("p95_us").as_double()
                  << " us; throughput " << std::setprecision(0)
                  << arms["scan"].at("throughput_per_s").as_double() << "->"
                  << arms["indexed"].at("throughput_per_s").as_double() << "/s\n";
    }
    lab::JsonObject report{
        {"format_version", int64_t(1)},
        {"description", "Synthetic in-memory lookup; per-pair arms run in fresh child processes."},
        {"settings", lab::JsonObject{
            {"seed", static_cast<int64_t>(seed)},
            {"pairs", static_cast<int64_t>(pairs)},
            {"records", static_cast<int64_t>(records)},
            {"queries_per_run", static_cast<int64_t>(queries)},
            {"cpp", "C++20"},
            {"record_shape", "id|title|campus"},
            {"hot_key_share", 0.8},
            {"correctness_checked", true},
        }},
        {"pairs", std::move(pair_list)},
    };
    std::ofstream ofs(out_file);
    ofs << lab::JsonVal(std::move(report)).dump(2) << "\n";
    std::cout << "wrote " << out_file << "\n";
    return 0;
}
