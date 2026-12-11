#include "json.hpp"
#include "sha256.hpp"

#include <sys/wait.h>
#include <unistd.h>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>

namespace fs = std::filesystem;
constexpr size_t LIMIT = 16 * 1024;

static void check(bool ok, const std::string& msg) {
    if (!ok) throw std::runtime_error(msg);
}

static std::string read_all(const fs::path& p) {
    std::ifstream ifs(p, std::ios::binary);
    return std::string(std::istreambuf_iterator<char>(ifs), std::istreambuf_iterator<char>());
}

static void write_all(const fs::path& p, const std::string& s) {
    std::ofstream ofs(p, std::ios::binary);
    ofs.write(s.data(), static_cast<std::streamsize>(s.size()));
}

static std::pair<int, std::pair<std::string, std::string>> exec_capture(const std::string& cmd) {
    fs::path tmp_out = fs::temp_directory_path() / ("cpp_del_out_" + std::to_string(::getpid()));
    fs::path tmp_err = fs::temp_directory_path() / ("cpp_del_err_" + std::to_string(::getpid()));
    std::string full = cmd + " >\"" + tmp_out.string() + "\" 2>\"" + tmp_err.string() + "\"";
    int st = std::system(full.c_str());
    int code = WIFEXITED(st) ? WEXITSTATUS(st) : 1;
    std::string o = read_all(tmp_out), e = read_all(tmp_err);
    fs::remove(tmp_out);
    fs::remove(tmp_err);
    while (!o.empty() && (o.back() == '\n' || o.back() == '\r')) o.pop_back();
    return {code, {o, e}};
}

static std::string run_cmd(const std::string& cmd, const std::string& reject = "") {
    auto [code, oe] = exec_capture(cmd);
    if (reject.empty()) {
        check(code == 0, cmd + " failed: " + oe.second);
    } else {
        check(code != 0 && oe.second.find(reject) != std::string::npos,
              "expected rejection '" + reject + "', got stderr='" + oe.second + "'");
        std::cout << "Observed expected rejection: " << reject << "\n";
    }
    return oe.first;
}

static std::string b64_encode(const std::string& data) {
    static const char tbl[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    int val = 0, valb = -6;
    for (unsigned char c : data) {
        val = (val << 8) + c;
        valb += 8;
        while (valb >= 0) {
            out.push_back(tbl[(val >> valb) & 0x3F]);
            valb -= 6;
        }
    }
    if (valb > -6) out.push_back(tbl[((val << 8) >> (valb + 8)) & 0x3F]);
    while (out.size() % 4) out.push_back('=');
    return out;
}

static std::string b64_decode(const std::string& in) {
    int T[256];
    std::fill(std::begin(T), std::end(T), -1);
    const std::string tbl = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    for (int i = 0; i < 64; ++i) T[static_cast<unsigned char>(tbl[i])] = i;
    std::string out;
    int val = 0, valb = -8;
    for (unsigned char c : in) {
        if (c == '=') break;
        if (T[c] == -1) throw std::runtime_error("invalid base64");
        val = (val << 6) + T[c];
        valb += 6;
        if (valb >= 0) {
            out.push_back(static_cast<char>((val >> valb) & 0xFF));
            valb -= 8;
        }
    }
    return out;
}

int main(int argc, char** argv) {
    std::string command = argc > 1 ? argv[1] : "test";
    fs::path shared = fs::exists("26-delivery/ci.sh") ? fs::canonical("26-delivery") : fs::canonical("..");
    fs::path release_cpp = shared / "cpp" / "release.cpp";
    fs::path inc_dir = shared.parent_path() / "common" / "cpp";

    fs::path origin = fs::current_path();
    fs::path tmp = fs::temp_directory_path() / ("cpp-delivery-" + std::to_string(::getpid()));
    fs::remove_all(tmp);
    fs::create_directories(tmp);
    fs::path release_bin = tmp / "release_bin";
    run_cmd("g++ -std=c++20 -O2 -I\"" + inc_dir.string() + "\" \"" + release_cpp.string() + "\" -lcrypto -o \"" + release_bin.string() + "\"");

    fs::current_path(tmp);
    try {
        fs::copy_file(shared / "ci.sh", "ci.sh", fs::copy_options::overwrite_existing);
        run_cmd("bash \"" + (shared / "setup.sh").string() + "\"");

        auto switch_ptr = [&](const std::string& target, const std::string& prior, const std::string& cand, const std::string& reject = "") {
            return run_cmd("\"" + release_bin.string() + "\" promote " + target + " " + prior + " " + cand, reject);
        };
        auto probe = [&](const std::string& target) {
            return run_cmd("\"" + release_bin.string() + "\" probe " + target);
        };
        auto current = [&](const std::string& target) {
            std::string s = read_all(fs::path(target) / "current");
            while (!s.empty() && (s.back() == '\n' || s.back() == '\r')) s.pop_back();
            return s;
        };
        auto verify_ptr = [&](const std::string& target, const std::string& wanted) {
            check(current(target) == wanted, target + " changed unexpectedly");
        };
        auto build = [&](const std::string& src) {
            write_all("src/__main__.py", src);
            return run_cmd("bash ci.sh");
        };
        auto pkg_path = [&](const std::string& dg) { return fs::path("store") / (dg + ".pyz"); };
        const char* gsha = std::getenv("GITHUB_SHA");
        std::string rev_env = gsha ? gsha : "local";

        auto ingest = [&](const lab::JsonObject& rec) {
            check(rec.at("revision").as_str() == rev_env, "wrong source revision");
            std::string blob = b64_decode(rec.at("payload").as_str());
            check(blob.size() <= LIMIT, "package exceeds exercise limit");
            std::string dg = lab::sha256_hex(blob);
            check(dg == rec.at("sha256").as_str(), "transfer digest mismatch");
            write_all(pkg_path(dg), blob);
            return dg;
        };
        auto release = [&](const std::string& cand, bool expect_rollback = false) {
            std::string old = current("live");
            switch_ptr("live", old, cand);
            auto [code, oe] = exec_capture("\"" + release_bin.string() + "\" probe live");
            if (code != 0) {
                switch_ptr("live", cand, old);
                verify_ptr("live", old);
                std::cout << "Restored: " << probe("live") << "\n";
                check(expect_rollback && oe.second.find("wrong report") != std::string::npos, oe.second);
                std::cout << "Detected wrong report and verified reversal.\n";
                return;
            }
            std::cout << oe.first << "\n";
            check(!expect_rollback, "a faulty candidate unexpectedly passed");
            verify_ptr("live", cand);
        };

        std::string source = read_all("src/__main__.py");
        std::string old = build(source);
        switch_ptr("live", "empty", old);
        std::cout << "Baseline: " << probe("live") << "\n";

        switch_ptr("staging", "empty", old);
        std::string bad_source = source;
        size_t pos = bad_source.find("sum(values)");
        bad_source.replace(pos, 11, "sum(max(0, n) for n in values)");
        std::string bad = build(bad_source);
        switch_ptr("staging", old, bad);
        std::cout << "Weak staging check: " << probe("staging") << "\n";
        release(bad, true);
        switch_ptr("live", bad, old, "stale approval");
        verify_ptr("live", old);
        {
            std::ofstream ofs(pkg_path(bad), std::ios::app | std::ios::binary);
            ofs << "x";
        }
        switch_ptr("live", old, bad, "artifact mismatch");
        verify_ptr("live", old);

        std::string ci_txt = read_all("ci.sh");
        size_t p2 = ci_txt.find("digest=$(sha256sum");
        ci_txt.replace(p2, 18, "check '60\\n44\\n-4\\n' 100\ndigest=$(sha256sum");
        write_all("ci.sh", ci_txt);
        run_cmd("bash ci.sh", "expected 100, got 104");

        std::string fixed = build(source + "\n# Signed cancellations are part of the report contract.\n");
        switch_ptr("staging", bad, fixed);
        std::cout << "Corrected staging: " << probe("staging") << "\n";
        std::string blob = read_all(pkg_path(fixed));
        lab::JsonObject rec{{"revision", rev_env}, {"sha256", fixed}, {"payload", b64_encode(blob)}};

        for (const auto& [field, val, reason] : std::vector<std::tuple<std::string, std::string, std::string>>{
                 {"sha256", std::string(64, '0'), "transfer digest mismatch"},
                 {"revision", "unexpected", "wrong source revision"},
             }) {
            auto bad_rec = rec;
            bad_rec[field] = val;
            bool caught = false;
            try { ingest(bad_rec); } catch (const std::runtime_error& e) {
                check(e.what() == reason, e.what());
                caught = true;
            }
            check(caught, "accepted invalid record");
            verify_ptr("live", old);
        }
        release(ingest(rec));
        std::cout << "Release checks passed.\n";
        (void)command;
    } catch (...) {
        fs::current_path(origin);
        fs::remove_all(tmp);
        throw;
    }
    fs::current_path(origin);
    fs::remove_all(tmp);
    return 0;
}
