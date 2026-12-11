#include "repair_drill.hpp"

#include <filesystem>
#include <iostream>
#include <string>

int main(int argc, char** argv) {
    std::filesystem::path out = "recovery-drill-output";
    for (int i = 1; i < argc; ++i) {
        if (std::string(argv[i]) == "--out" && i + 1 < argc) out = argv[++i];
    }
    recovery::run_drill(out);
    return 0;
}
