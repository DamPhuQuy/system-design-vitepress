#include "http_loopback.hpp"
#include "rehearse.hpp"

#include <unistd.h>
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace fs = std::filesystem;

static void check(bool ok, const char* msg) {
    if (!ok) throw std::runtime_error(msg);
}

static k8s::Snapshot make_snap() {
    lab::JsonObject probe = {{"httpGet", lab::JsonObject{{"path", "/ready"}}}};
    lab::JsonObject tmpl_spec = {{"containers", lab::JsonArray{lab::JsonObject{{"readinessProbe", probe}}}}};
    lab::JsonObject dep{
        {"metadata", lab::JsonObject{{"generation", int64_t(2)}, {"annotations", lab::JsonObject{{"deployment.kubernetes.io/revision", "1"}}}}},
        {"status", lab::JsonObject{{"observedGeneration", int64_t(2)}, {"readyReplicas", int64_t(2)}, {"availableReplicas", int64_t(2)}, {"updatedReplicas", int64_t(2)}}},
        {"spec", lab::JsonObject{{"replicas", int64_t(2)}, {"template", lab::JsonObject{{"spec", tmpl_spec}}}}},
    };
    lab::JsonArray pod_items;
    lab::JsonArray slice_items;
    for (const char* n : {"a", "b"}) {
        pod_items.push_back(lab::JsonObject{
            {"metadata", lab::JsonObject{{"name", n}}},
            {"spec", tmpl_spec},
            {"status", lab::JsonObject{{"phase", "Running"}, {"conditions", lab::JsonArray{lab::JsonObject{{"type", "Ready"}, {"status", "True"}}}}}},
        });
        slice_items.push_back(lab::JsonObject{
            {"endpoints", lab::JsonArray{lab::JsonObject{{"targetRef", lab::JsonObject{{"name", n}}}, {"conditions", lab::JsonObject{{"ready", true}}}}}},
        });
    }
    return k8s::state(dep, lab::JsonObject{{"items", pod_items}}, lab::JsonObject{{"items", slice_items}},
                      lab::JsonObject{{"spec", lab::JsonObject{{"selector", lab::JsonObject{{"app", "lab-api"}}}}}});
}

int main() {
    // 1. Health & fault stages
    {
        auto s = make_snap();
        std::map<std::string, k8s::ProbeCheck> checks{{"local", {200, "", ""}}, {"route", {200, "a", ""}}};
        for (const auto& st : {"baseline", "undo", "repaired"}) check(k8s::matches(st, s, checks), "healthy mismatch");
        auto bad = s;
        bad.current = false;
        check(!k8s::matches("baseline", bad, checks), "current=false passed");

        s.updated = 1;
        s.template_probe = "/missing";
        s.pods["c"] = {"Running", false, "/missing"};
        check(!k8s::matches("broken-probe", s, checks), "needs new_probe");
        checks["new_probe"] = {404, "c", ""};
        check(k8s::matches("broken-probe", s, checks), "broken-probe failed");

        auto s2 = make_snap();
        s2.selector = "missing";
        s2.destinations.clear();
        std::map<std::string, k8s::ProbeCheck> checks2{{"local", {200, "", ""}}, {"route", {0, "", "ConnectionRefusedError"}}};
        check(k8s::matches("broken-route", s2, checks2), "broken-route failed");
        checks2["local"].status = 404;
        check(!k8s::matches("broken-route", s2, checks2), "broken-route local 404 passed");
    }

    // 2. Streak reset, collision, scoped cleanup, remote docker rejection
    fs::path tmp = fs::temp_directory_path() / "cpp-k8s-test";
    fs::remove_all(tmp);
    fs::create_directories(tmp);
    {
        auto s = make_snap();
        k8s::Drill d({}, tmp.string(), "unique");
        d.sleep_ms = [](int) {};
        int calls = 0;
        d.snapshot_fn = [&]() {
            calls++;
            if (calls == 2) throw k8s::Failure("transient");
            return s;
        };
        d.probe_fn = [](const std::string&, const std::string&, const std::string&, const std::string&) {
            return k8s::ProbeCheck{200, "a", ""};
        };
        d.wait("baseline");
        check(calls == 4, "streak reset failed");

        k8s::Drill d2({}, tmp.string(), "unique");
        int rcalls = 0;
        d2.runner = [&](const std::vector<std::string>&, const std::map<std::string, std::string>&) {
            rcalls++;
            return std::string("unique");
        };
        bool threw = false;
        try { d2.execute(); } catch (const k8s::Failure&) { threw = true; }
        check(threw && rcalls == 1, "collision guard failed");

        k8s::Drill d3({}, tmp.string(), "unique");
        std::vector<std::vector<std::string>> log;
        d3.events_fn = []() {};
        d3.exercise_fn = []() { throw k8s::Failure("injected"); };
        d3.runner = [&](const std::vector<std::string>& argv, const std::map<std::string, std::string>& env) {
            check(env.at("KUBECONFIG") == d3.cfg, "wrong kubeconfig");
            log.push_back(argv);
            return std::string("");
        };
        threw = false;
        try { d3.execute(); } catch (const k8s::Failure&) { threw = true; }
        check(threw && log.back() == std::vector<std::string>{"kind", "delete", "cluster", "--name", "unique"}, "cleanup failed");

        bool remote_rejected = false;
        try {
            k8s::local_env({{"DOCKER_HOST", "tcp://example.invalid"}},
                           [](const std::string&) { return true; },
                           [](const std::vector<std::string>&, const std::map<std::string, std::string>&) { return std::string(""); });
        } catch (const k8s::Failure&) { remote_rejected = true; }
        check(remote_rejected, "remote docker accepted");
    }

    // 3. Loopback HTTP observer
    {
        char hn[256] = {};
        ::gethostname(hn, sizeof(hn) - 1);
        std::string host(hn);
        lab::LoopbackServer srv([&](const lab::HttpRequest& req) -> lab::HttpResponse {
            int st = (req.path == "/" || req.path == "/ready") ? 200 : 404;
            return {st, "text/plain", host + "\n", false};
        });
        srv.start_background();
        int port = srv.port();
        for (const auto& [p, exp] : std::vector<std::pair<std::string, int>>{{"/", 200}, {"/ready", 200}, {"/missing", 404}}) {
            auto res = lab::http_request("127.0.0.1", port, "GET", p);
            while (!res.body.empty() && (res.body.back() == '\n' || res.body.back() == '\r')) res.body.pop_back();
            check(res.status == exp && res.body == host, "loopback HTTP mismatch");
        }
        srv.stop();
        auto closed = lab::http_request("127.0.0.1", port, "GET", "/");
        check(!closed.transport_error.empty(), "expected closed socket error");
    }

    fs::remove_all(tmp);
    std::cout << "Ran 8 C++ k8s offline tests: OK\n";
    return 0;
}
