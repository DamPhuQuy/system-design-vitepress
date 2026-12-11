#include "gate.hpp"

#include <fstream>
#include <iomanip>
#include <iostream>
#include <iterator>

int main(int argc, char** argv) {
    if (argc != 2) {
        std::cerr << "usage: gate <results.json>\n";
        return 2;
    }
    lab::JsonVal report;
    try {
        std::ifstream ifs(argv[1]);
        if (!ifs) throw std::runtime_error("file open failed");
        std::string raw((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());
        report = lab::parse_json(raw);
    } catch (const std::exception& exc) {
        std::cout << "INCONCLUSIVE: cannot read benchmark report: " << exc.what() << "\n";
        return 2;
    }
    auto dec = benchgate::evaluate(report);
    std::cout << dec.status << ": " << dec.reason << "\n";
    for (const auto& [name, iv] : dec.intervals) {
        std::cout << "  " << name << ": mean " << std::fixed << std::setprecision(2) << iv.mean
                  << "%, 95% CI [" << iv.low << "%, " << iv.high << "%]\n";
    }
    std::cout << "  Margins: p95 regression <= 5%; throughput loss <= 5%.\n";
    if (dec.status == "PASS") return 0;
    if (dec.status == "REGRESSION") return 1;
    return 2;
}
