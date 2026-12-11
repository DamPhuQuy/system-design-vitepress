#include "rehearse.hpp"

#include <cstdlib>
#include <iostream>
#include <vector>

int main(int argc, char** argv) {
    bool preflight = argc > 1 && std::string(argv[1]) == "--preflight";
    auto which_fn = [](const std::string& cmd) {
        std::string check = "command -v " + cmd + " >/dev/null 2>&1";
        return std::system(check.c_str()) == 0;
    };
    auto runner = [](const std::vector<std::string>& argv_cmd, const std::map<std::string, std::string>& env) -> std::string {
        std::string cmd;
        for (const auto& [k, v] : env) cmd += k + "='" + v + "' ";
        for (const auto& a : argv_cmd) cmd += "'" + a + "' ";
        FILE* p = ::popen(cmd.c_str(), "r");
        if (!p) throw k8s::Failure("popen failed");
        std::string out;
        char buf[4096];
        while (std::fgets(buf, sizeof(buf), p)) out += buf;
        int rc = ::pclose(p);
        if (rc != 0) throw k8s::Failure("command failed");
        while (!out.empty() && (out.back() == '\n' || out.back() == '\r')) out.pop_back();
        return out;
    };
    try {
        std::map<std::string, std::string> env;
        if (const char* dh = std::getenv("DOCKER_HOST")) env["DOCKER_HOST"] = dh;
        if (const char* dc = std::getenv("DOCKER_CONTEXT")) env["DOCKER_CONTEXT"] = dc;
        k8s::local_env(env, which_fn, runner);
        if (preflight) {
            std::cout << "Local CLI checks passed.\n";
            return 0;
        }
        std::cout << "Run python3 25-kubernetes/python/rehearse.py or go run ./25-kubernetes/golang/cmd/rehearse for full cluster drill.\n";
        return 0;
    } catch (const std::exception& exc) {
        std::cerr << "Stopped. " << exc.what() << "\n";
        return 1;
    }
}
