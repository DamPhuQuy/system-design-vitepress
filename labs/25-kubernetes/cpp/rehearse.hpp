#pragma once

#include "json.hpp"

#include <algorithm>
#include <chrono>
#include <filesystem>
#include <functional>
#include <map>
#include <set>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

namespace k8s {

struct Failure : std::runtime_error {
    using std::runtime_error::runtime_error;
};

struct PodSummary {
    std::string phase;
    bool ready = false;
    std::string probe;
};

struct Snapshot {
    bool current = false;
    int ready = 0;
    int available = 0;
    int updated = 0;
    int desired = 0;
    std::string selector;
    std::string revision;
    std::string template_probe;
    std::vector<std::string> destinations;
    std::map<std::string, PodSummary> pods;
};

struct ProbeCheck {
    int status = 0;
    std::string pod;
    std::string transport;
};

inline std::map<std::string, std::string> local_env(
    std::map<std::string, std::string> env,
    const std::function<bool(const std::string&)>& which_fn,
    const std::function<std::string(const std::vector<std::string>&, const std::map<std::string, std::string>&)>& runner) {
    std::vector<std::string> missing;
    for (const auto& cmd : {"docker", "kind", "kubectl"}) {
        if (!which_fn(cmd)) missing.push_back(cmd);
    }
    if (!missing.empty()) throw Failure("Missing required CLI tools");
    env["KIND_EXPERIMENTAL_PROVIDER"] = "docker";
    std::string host = env.contains("DOCKER_HOST") ? env["DOCKER_HOST"] : "";
    if (env.contains("DOCKER_CONTEXT") || host.empty()) {
        host = runner({"docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"}, env);
    }
    if (host.rfind("unix:///", 0) != 0) {
        throw Failure("Select a local Docker Unix socket for this disposable lab.");
    }
    env.erase("DOCKER_CONTEXT");
    env["DOCKER_HOST"] = host;
    return env;
}

inline Snapshot state(const lab::JsonObject& deployment, const lab::JsonObject& pods,
                      const lab::JsonObject& slices, const lab::JsonObject& service) {
    Snapshot s;
    const auto& meta = deployment.at("metadata").as_object();
    const auto& spec = deployment.at("spec").as_object();
    const auto& status = deployment.at("status").as_object();
    int64_t gen = meta.at("generation").as_int();
    int64_t obs_gen = status.contains("observedGeneration") ? status.at("observedGeneration").as_int() : 0;
    s.current = obs_gen >= gen;
    s.ready = status.contains("readyReplicas") ? static_cast<int>(status.at("readyReplicas").as_int()) : 0;
    s.available = status.contains("availableReplicas") ? static_cast<int>(status.at("availableReplicas").as_int()) : 0;
    s.updated = status.contains("updatedReplicas") ? static_cast<int>(status.at("updatedReplicas").as_int()) : 0;
    s.desired = static_cast<int>(spec.at("replicas").as_int());
    s.selector = service.at("spec").as_object().at("selector").as_object().at("app").as_str();
    if (meta.contains("annotations") && meta.at("annotations").as_object().contains("deployment.kubernetes.io/revision")) {
        s.revision = meta.at("annotations").as_object().at("deployment.kubernetes.io/revision").as_str();
    }
    s.template_probe = spec.at("template").as_object().at("spec").as_object()
        .at("containers").as_array()[0].as_object().at("readinessProbe").as_object()
        .at("httpGet").as_object().at("path").as_str();

    for (const auto& rp : pods.at("items").as_array()) {
        const auto& pod = rp.as_object();
        const auto& pm = pod.at("metadata").as_object();
        if (pm.contains("deletionTimestamp") && !pm.at("deletionTimestamp").is_null()) continue;
        const auto& ps = pod.at("status").as_object();
        bool rdy = false;
        if (ps.contains("conditions")) {
            for (const auto& rc : ps.at("conditions").as_array()) {
                const auto& c = rc.as_object();
                if (c.at("type").as_str() == "Ready" && c.at("status").as_str() == "True") rdy = true;
            }
        }
        std::string probe = pod.at("spec").as_object().at("containers").as_array()[0].as_object()
            .at("readinessProbe").as_object().at("httpGet").as_object().at("path").as_str();
        s.pods[pm.at("name").as_str()] = PodSummary{ps.at("phase").as_str(), rdy, probe};
    }

    std::set<std::string> dest_set;
    for (const auto& rs : slices.at("items").as_array()) {
        for (const auto& re : rs.as_object().at("endpoints").as_array()) {
            const auto& e = re.as_object();
            if (e.contains("conditions")) {
                const auto& c = e.at("conditions").as_object();
                if (c.contains("ready") && c.at("ready").is_bool() && !c.at("ready").as_bool()) continue;
                if (c.contains("terminating") && c.at("terminating").is_bool() && c.at("terminating").as_bool()) continue;
            }
            dest_set.insert(e.at("targetRef").as_object().at("name").as_str());
        }
    }
    s.destinations.assign(dest_set.begin(), dest_set.end());
    return s;
}

inline bool matches(const std::string& stage, const Snapshot& s, const std::map<std::string, ProbeCheck>& checks) {
    std::set<std::string> healthy, broken;
    for (const auto& [p, d] : s.pods) {
        if (d.ready && d.probe == "/ready") healthy.insert(p);
        if (!d.ready && d.phase == "Running" && d.probe == "/missing") broken.insert(p);
    }
    if (!s.current || s.desired != 2 || s.ready != 2 || s.available != 2) return false;
    if (healthy.size() != 2 || !checks.contains("local") || checks.at("local").status != 200) return false;
    ProbeCheck route = checks.contains("route") ? checks.at("route") : ProbeCheck{};
    bool routed = route.status == 200 && healthy.contains(route.pod);
    if (stage == "broken-route") {
        return s.selector == "missing" && s.destinations.empty() && s.updated == 2 &&
               s.template_probe == "/ready" && s.pods.size() == 2 &&
               (route.transport == "ConnectionRefusedError" || route.transport == "TimeoutError" ||
                route.transport == "ConnectionResetError");
    }
    std::set<std::string> dests(s.destinations.begin(), s.destinations.end());
    if (s.selector != "lab-api" || dests != healthy || !routed) return false;
    if (stage == "broken-probe") {
        ProbeCheck probe = checks.contains("new_probe") ? checks.at("new_probe") : ProbeCheck{};
        return s.template_probe == "/missing" && s.updated == 1 && broken.size() == 1 &&
               probe.status == 404 && broken.contains(probe.pod);
    }
    return (stage == "baseline" || stage == "undo" || stage == "repaired") &&
           s.template_probe == "/ready" && s.updated == 2 && s.pods.size() == 2;
}

class Drill {
public:
    std::string name;
    std::string cfg;
    std::map<std::string, std::string> env;
    std::function<std::string(const std::vector<std::string>&, const std::map<std::string, std::string>&)> runner;
    std::function<void(int)> sleep_ms = [](int ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); };
    std::function<Snapshot()> snapshot_fn;
    std::function<ProbeCheck(const std::string&, const std::string&, const std::string&, const std::string&)> probe_fn;
    std::function<void()> events_fn;
    std::function<void()> exercise_fn;

    Drill(std::map<std::string, std::string> base_env, const std::string& root, std::string cluster_name)
        : name(std::move(cluster_name)), cfg((std::filesystem::path(root) / "config").string()), env(std::move(base_env)) {
        env["KUBECONFIG"] = cfg;
    }

    Snapshot wait(const std::string& stage, int deadline_sec = 100) {
        auto end = std::chrono::steady_clock::now() + std::chrono::seconds(deadline_sec);
        int streak = 0;
        Snapshot last;
        while (std::chrono::steady_clock::now() < end) {
            bool ok = false;
            try {
                last = snapshot_fn();
                std::map<std::string, ProbeCheck> checks;
                std::string first_ready;
                for (const auto& [p, d] : last.pods) {
                    if (d.ready) { first_ready = p; break; }
                }
                if (!first_ready.empty()) {
                    checks["local"] = probe_fn(first_ready, "127.0.0.1", "8080", "/");
                    checks["route"] = probe_fn(first_ready, "api", "80", "/");
                }
                if (stage == "broken-probe") {
                    for (const auto& [p, d] : last.pods) {
                        if (d.probe == "/missing" && d.phase == "Running") {
                            checks["new_probe"] = probe_fn(p, "127.0.0.1", "8080", "/missing");
                            break;
                        }
                    }
                }
                ok = matches(stage, last, checks);
            } catch (const Failure&) {
                ok = false;
            }
            streak = ok ? streak + 1 : 0;
            if (streak >= 2) return last;
            sleep_ms(2000);
        }
        throw Failure("Could not verify " + stage);
    }

    void execute() {
        std::string listed = runner({"kind", "get", "clusters"}, env);
        if (listed.find(name) != std::string::npos) {
            throw Failure("Unexpected name collision. No cluster changed.");
        }
        try {
            runner({"kind", "create", "cluster", "--name", name, "--kubeconfig", cfg, "--wait", "120s"}, env);
            exercise_fn();
        } catch (...) {
            if (events_fn) events_fn();
            runner({"kind", "delete", "cluster", "--name", name}, env);
            throw;
        }
        runner({"kind", "delete", "cluster", "--name", name}, env);
    }
};

}  // namespace k8s
