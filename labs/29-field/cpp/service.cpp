#include "service.hpp"

#include <chrono>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <sstream>
#include <thread>

namespace fs = std::filesystem;

int main(int argc, char** argv) {
    if (argc < 2) {
        std::cerr << "usage: service <directory> [--init] [--port N]\n";
        return 1;
    }
    fs::path root = argv[1];
    int port = 0;
    bool init = false;
    for (int i = 2; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--init") init = true;
        else if (a == "--port" && i + 1 < argc) port = std::stoi(argv[++i]);
    }
    fs::path db = root / "site.db";
    if (init) {
        fs::create_directories(root);
        field::create_db(db.string(), static_cast<int64_t>(std::time(nullptr)));
        for (const auto& [site, tok] : field::credentials()) {
            std::ofstream ofs(root / (site + ".header"));
            ofs << "Authorization: Bearer " << tok << "\n";
        }
    }
    std::map<std::string, std::string> tokens;
    for (const std::string& site : {"A", "B"}) {
        std::ifstream ifs(root / (site + ".header"));
        std::string tok;
        while (ifs >> tok) {}
        tokens[site] = tok;
    }
    auto srv = field::start_server(db.string(), tokens, []() { return static_cast<int64_t>(std::time(nullptr)); }, {}, port);
    std::cout << "Listening at http://127.0.0.1:" << srv->port() << "\n" << std::flush;
    while (true) std::this_thread::sleep_for(std::chrono::seconds(60));
}
