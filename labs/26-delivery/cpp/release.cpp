#include "sha256.hpp"

#include <fcntl.h>
#include <sys/file.h>
#include <unistd.h>
#include <algorithm>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;

static void require(bool ok, const std::string& msg) {
    if (!ok) {
        std::cerr << msg << "\n";
        std::exit(1);
    }
}

static bool is_hex64(const std::string& s) {
    return s.size() == 64 && std::all_of(s.begin(), s.end(), [](unsigned char c) {
        return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
    });
}

static std::string read_file(const fs::path& p) {
    std::ifstream ifs(p, std::ios::binary);
    return std::string(std::istreambuf_iterator<char>(ifs), std::istreambuf_iterator<char>());
}

static fs::path artifact(const std::string& digest) {
    require(is_hex64(digest), "invalid digest");
    fs::path p = fs::path("store") / (digest + ".pyz");
    require(fs::exists(p) && lab::sha256_hex(read_file(p)) == digest, "artifact mismatch");
    return p;
}

int main(int argc, char** argv) {
    require(argc >= 3, "use promote or probe");
    std::string op = argv[1];
    std::string env = argv[2];
    require(env == "staging" || env == "live", "unknown target");

    fs::path root = env;
    fs::path pointer = root / "current";
    int lock_fd = ::open((root / "lock").c_str(), O_CREAT | O_RDWR, 0644);
    require(lock_fd >= 0, "open lock failed");
    ::flock(lock_fd, LOCK_EX);

    std::string current = "empty";
    if (fs::exists(pointer)) {
        current = read_file(pointer);
        while (!current.empty() && (current.back() == '\n' || current.back() == '\r')) current.pop_back();
    }

    if (op == "promote") {
        require(argc == 5, "promote requires expected and candidate");
        std::string expected = argv[3], candidate = argv[4];
        require(current == expected, "stale approval");
        artifact(candidate);
        fs::path tmp = root / (".current.tmp." + std::to_string(::getpid()));
        {
            std::ofstream ofs(tmp, std::ios::binary);
            ofs << candidate << "\n";
        }
        fs::rename(tmp, pointer);
        std::cout << env << " " << current << " -> " << candidate << "\n";
    } else if (op == "probe") {
        fs::path pkg = artifact(current);
        std::string cmd = "python3 \"" + pkg.string() + "\" < \"" + (root / "sample").string() + "\"";
        FILE* pipe = ::popen(cmd.c_str(), "r");
        require(pipe != nullptr, "popen failed");
        std::string out;
        char buf[256];
        while (std::fgets(buf, sizeof(buf), pipe)) out += buf;
        int rc = ::pclose(pipe);
        require(rc == 0, "probe execution failed");
        while (!out.empty() && (out.back() == '\n' || out.back() == '\r')) out.pop_back();
        std::cout << env << " " << current << " observed " << out << "\n";
        require(out == "100", "wrong report");
    } else {
        ::flock(lock_fd, LOCK_UN);
        ::close(lock_fd);
        require(false, "use promote or probe");
    }
    ::flock(lock_fd, LOCK_UN);
    ::close(lock_fd);
    return 0;
}
