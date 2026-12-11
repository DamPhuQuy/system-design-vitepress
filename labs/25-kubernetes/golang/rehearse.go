package k8s

import (
	"encoding/json"
	"errors"
	"fmt"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

const Namespace = "practice"

type ErrFailure struct {
	Msg string
}

func (e ErrFailure) Error() string { return e.Msg }

type PodSummary struct {
	Phase string
	Ready bool
	Probe string
}

type Snapshot struct {
	Current      bool
	Ready        int
	Available    int
	Updated      int
	Desired      int
	Selector     string
	Revision     string
	Template     string
	Destinations []string
	Pods         map[string]PodSummary
}

type ProbeCheck struct {
	Status    int    `json:"status,omitempty"`
	Pod       string `json:"pod,omitempty"`
	Transport string `json:"transport,omitempty"`
}

func DefaultRun(argv []string, env []string) (string, error) {
	cmd := exec.Command(argv[0], argv[1:]...)
	cmd.Env = env
	out, err := cmd.CombinedOutput()
	if err != nil {
		return "", ErrFailure{Msg: fmt.Sprintf("%s failed: %s", strings.Join(argv[:min(3, len(argv))], " "), strings.TrimSpace(string(out)))}
	}
	return strings.TrimSpace(string(out)), nil
}

func LocalEnv(envMap map[string]string, lookPath func(string) (string, error), runner func([]string, []string) (string, error)) ([]string, error) {
	var missing []string
	for _, cmd := range []string{"docker", "kind", "kubectl"} {
		if _, err := lookPath(cmd); err != nil {
			missing = append(missing, cmd)
		}
	}
	if len(missing) > 0 {
		return nil, ErrFailure{Msg: "Missing " + strings.Join(missing, ", ") + ". See 25-kubernetes/README.md for prerequisites."}
	}
	cloned := map[string]string{}
	for k, v := range envMap {
		cloned[k] = v
	}
	cloned["KIND_EXPERIMENTAL_PROVIDER"] = "docker"
	host := cloned["DOCKER_HOST"]
	if cloned["DOCKER_CONTEXT"] != "" || host == "" {
		out, err := runner([]string{"docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"}, mapToEnv(cloned))
		if err != nil {
			return nil, err
		}
		host = out
	}
	if !strings.HasPrefix(host, "unix:///") {
		return nil, ErrFailure{Msg: "Select a local Docker Unix socket for this disposable lab."}
	}
	delete(cloned, "DOCKER_CONTEXT")
	cloned["DOCKER_HOST"] = host
	return mapToEnv(cloned), nil
}

func mapToEnv(m map[string]string) []string {
	out := make([]string, 0, len(m))
	for k, v := range m {
		out = append(out, k+"="+v)
	}
	sort.Strings(out)
	return out
}

func State(deployment, pods, slices, service map[string]any) Snapshot {
	meta := deployment["metadata"].(map[string]any)
	spec := deployment["spec"].(map[string]any)
	status, _ := deployment["status"].(map[string]any)
	gen := intVal(meta["generation"])
	obsGen := intVal(status["observedGeneration"])
	tmplProbe := spec["template"].(map[string]any)["spec"].(map[string]any)["containers"].([]any)[0].(map[string]any)["readinessProbe"].(map[string]any)["httpGet"].(map[string]any)["path"].(string)
	ann, _ := meta["annotations"].(map[string]any)
	rev, _ := ann["deployment.kubernetes.io/revision"].(string)

	live := map[string]PodSummary{}
	for _, rawPod := range pods["items"].([]any) {
		pod := rawPod.(map[string]any)
		pm := pod["metadata"].(map[string]any)
		if pm["deletionTimestamp"] != nil {
			continue
		}
		ps, _ := pod["status"].(map[string]any)
		ready := false
		if conds, ok := ps["conditions"].([]any); ok {
			for _, rc := range conds {
				c := rc.(map[string]any)
				if c["type"] == "Ready" && c["status"] == "True" {
					ready = true
				}
			}
		}
		probePath := pod["spec"].(map[string]any)["containers"].([]any)[0].(map[string]any)["readinessProbe"].(map[string]any)["httpGet"].(map[string]any)["path"].(string)
		phase, _ := ps["phase"].(string)
		live[pm["name"].(string)] = PodSummary{Phase: phase, Ready: ready, Probe: probePath}
	}

	destSet := map[string]bool{}
	for _, rs := range slices["items"].([]any) {
		sl := rs.(map[string]any)
		eps, _ := sl["endpoints"].([]any)
		for _, re := range eps {
			e := re.(map[string]any)
			conds, _ := e["conditions"].(map[string]any)
			if b, ok := conds["ready"].(bool); ok && !b {
				continue
			}
			if b, ok := conds["terminating"].(bool); ok && b {
				continue
			}
			name := "?"
			if tr, ok := e["targetRef"].(map[string]any); ok {
				if n, ok := tr["name"].(string); ok {
					name = n
				}
			}
			destSet[name] = true
		}
	}
	dests := make([]string, 0, len(destSet))
	for k := range destSet {
		dests = append(dests, k)
	}
	sort.Strings(dests)
	sel, _ := service["spec"].(map[string]any)["selector"].(map[string]any)["app"].(string)

	return Snapshot{
		Current:      obsGen >= gen,
		Ready:        intVal(status["readyReplicas"]),
		Available:    intVal(status["availableReplicas"]),
		Updated:      intVal(status["updatedReplicas"]),
		Desired:      intVal(spec["replicas"]),
		Selector:     sel,
		Revision:     rev,
		Template:     tmplProbe,
		Destinations: dests,
		Pods:         live,
	}
}

func intVal(v any) int {
	switch x := v.(type) {
	case int:
		return x
	case float64:
		return int(x)
	default:
		return 0
	}
}

func Matches(stage string, s Snapshot, checks map[string]ProbeCheck) bool {
	healthy := map[string]bool{}
	broken := map[string]bool{}
	for p, d := range s.Pods {
		if d.Ready && d.Probe == "/ready" {
			healthy[p] = true
		}
		if !d.Ready && d.Phase == "Running" && d.Probe == "/missing" {
			broken[p] = true
		}
	}
	if !s.Current || s.Desired != 2 || s.Ready != 2 || s.Available != 2 {
		return false
	}
	if len(healthy) != 2 || checks["local"].Status != 200 {
		return false
	}
	route := checks["route"]
	routed := route.Status == 200 && healthy[route.Pod]
	if stage == "broken-route" {
		return s.Selector == "missing" && len(s.Destinations) == 0 && s.Updated == 2 &&
			s.Template == "/ready" && len(s.Pods) == 2 &&
			(route.Transport == "ConnectionRefusedError" || route.Transport == "TimeoutError" || route.Transport == "ConnectionResetError")
	}
	if s.Selector != "lab-api" || len(s.Destinations) != len(healthy) || !routed {
		return false
	}
	for _, d := range s.Destinations {
		if !healthy[d] {
			return false
		}
	}
	if stage == "broken-probe" {
		probe := checks["new_probe"]
		return s.Template == "/missing" && s.Updated == 1 && len(broken) == 1 &&
			probe.Status == 404 && broken[probe.Pod]
	}
	return (stage == "baseline" || stage == "undo" || stage == "repaired") &&
		s.Template == "/ready" && s.Updated == 2 && len(s.Pods) == 2
}

type Drill struct {
	Name     string
	Cfg      string
	Env      []string
	Runner   func([]string, []string) (string, error)
	Sleep    func(time.Duration)
	SnapFn   func() (Snapshot, error)
	ProbeFn  func(pod, host, port, path string) (ProbeCheck, error)
	EventsFn func()
	ExerFn   func() error
}

func NewDrill(env []string, root, name string) *Drill {
	cfg := filepath.Join(root, "config")
	return &Drill{
		Name:   name,
		Cfg:    cfg,
		Env:    append(append([]string(nil), env...), "KUBECONFIG="+cfg),
		Runner: DefaultRun,
		Sleep:  time.Sleep,
	}
}

func (d *Drill) k(args ...string) (string, error) {
	full := append([]string{"kubectl", "--kubeconfig", d.Cfg, "--context", "kind-" + d.Name, "--namespace", Namespace}, args...)
	return d.Runner(full, d.Env)
}

func (d *Drill) getJSON(args ...string) (map[string]any, error) {
	out, err := d.k(append(append([]string{"get"}, args...), "-o", "json")...)
	if err != nil {
		return nil, err
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(out), &m); err != nil {
		return nil, err
	}
	return m, nil
}

func (d *Drill) Snapshot() (Snapshot, error) {
	if d.SnapFn != nil {
		return d.SnapFn()
	}
	dep, err := d.getJSON("deployment", "api")
	if err != nil {
		return Snapshot{}, err
	}
	pods, err := d.getJSON("pods", "-l", "app=lab-api")
	if err != nil {
		return Snapshot{}, err
	}
	slices, err := d.getJSON("endpointslices", "-l", "kubernetes.io/service-name=api")
	if err != nil {
		return Snapshot{}, err
	}
	svc, err := d.getJSON("service", "api")
	if err != nil {
		return Snapshot{}, err
	}
	return State(dep, pods, slices, svc), nil
}

func (d *Drill) Probe(pod, host, port, path string) (ProbeCheck, error) {
	if d.ProbeFn != nil {
		return d.ProbeFn(pod, host, port, path)
	}
	out, err := d.k("exec", pod, "--", "python3", "-c", "import http.client,json,sys;c=http.client.HTTPConnection(sys.argv[1],int(sys.argv[2]),timeout=3);c.request('GET',sys.argv[3]);r=c.getresponse();print(json.dumps({'status':r.status,'pod':r.read(256).decode().strip()}))", host, port, path)
	if err != nil {
		return ProbeCheck{}, err
	}
	var pc ProbeCheck
	if err := json.Unmarshal([]byte(out), &pc); err != nil {
		return ProbeCheck{}, err
	}
	return pc, nil
}

func (d *Drill) Wait(stage string) (Snapshot, error) {
	deadline := time.Now().Add(100 * time.Second)
	streak := 0
	var last Snapshot
	for time.Now().Before(deadline) {
		checks := map[string]ProbeCheck{}
		var err error
		last, err = d.Snapshot()
		ok := false
		if err == nil {
			var ready []string
			for p, pd := range last.Pods {
				if pd.Ready {
					ready = append(ready, p)
				}
			}
			sort.Strings(ready)
			if len(ready) > 0 {
				checks["local"], err = d.Probe(ready[0], "127.0.0.1", "8080", "/")
				if err == nil {
					checks["route"], err = d.Probe(ready[0], "api", "80", "/")
				}
			}
			if err == nil && stage == "broken-probe" {
				for p, pd := range last.Pods {
					if pd.Probe == "/missing" && pd.Phase == "Running" {
						checks["new_probe"], err = d.Probe(p, "127.0.0.1", "8080", "/missing")
						break
					}
				}
			}
			if err == nil {
				ok = Matches(stage, last, checks)
			}
		}
		if err != nil {
			var fe ErrFailure
			if !errors.As(err, &fe) {
				return Snapshot{}, err
			}
			ok = false
		}
		if ok {
			streak++
		} else {
			streak = 0
		}
		if streak >= 2 {
			return last, nil
		}
		d.Sleep(2 * time.Second)
	}
	return Snapshot{}, ErrFailure{Msg: "Could not verify " + stage}
}

var digitRe = regexp.MustCompile(`^[0-9]+$`)

func (d *Drill) Exercise(manifestPath string) error {
	if d.ExerFn != nil {
		return d.ExerFn()
	}
	if _, err := d.k("create", "namespace", Namespace); err != nil {
		return err
	}
	if _, err := d.k("apply", "-f", manifestPath); err != nil {
		return err
	}
	if _, err := d.k("rollout", "status", "deployment/api", "--timeout=180s"); err != nil {
		return err
	}
	base, err := d.Wait("baseline")
	if err != nil {
		return err
	}
	if !digitRe.MatchString(base.Revision) {
		return ErrFailure{Msg: "Missing known-good Deployment revision."}
	}
	if _, err := d.k("patch", "deployment", "api", "--type=json", "-p",
		`[{"op":"replace","path":"/spec/template/spec/containers/0/readinessProbe/httpGet/path","value":"/missing"}]`); err != nil {
		return err
	}
	if _, err := d.Wait("broken-probe"); err != nil {
		return err
	}
	if _, err := d.k("rollout", "undo", "deployment/api", "--to-revision="+base.Revision); err != nil {
		return err
	}
	if _, err := d.Wait("undo"); err != nil {
		return err
	}
	if _, err := d.k("patch", "service", "api", "--type=merge", "-p", `{"spec":{"selector":{"app":"missing"}}}`); err != nil {
		return err
	}
	if _, err := d.Wait("broken-route"); err != nil {
		return err
	}
	if _, err := d.k("apply", "-f", manifestPath); err != nil {
		return err
	}
	_, err = d.Wait("repaired")
	return err
}

func (d *Drill) Execute(manifestPath string) error {
	clusters := func() ([]string, error) {
		out, err := d.Runner([]string{"kind", "get", "clusters"}, d.Env)
		if err != nil {
			return nil, err
		}
		if out == "" {
			return nil, nil
		}
		return strings.Split(out, "\n"), nil
	}
	existing, err := clusters()
	if err != nil {
		return err
	}
	for _, c := range existing {
		if c == d.Name {
			return ErrFailure{Msg: "Unexpected name collision. No cluster changed."}
		}
	}
	if _, err := d.Runner([]string{"kind", "create", "cluster", "--name", d.Name, "--kubeconfig", d.Cfg, "--wait", "120s"}, d.Env); err != nil {
		_, _ = d.Runner([]string{"kind", "delete", "cluster", "--name", d.Name}, d.Env)
		return err
	}
	exErr := d.Exercise(manifestPath)
	if exErr != nil && d.EventsFn != nil {
		d.EventsFn()
	}
	_, delErr := d.Runner([]string{"kind", "delete", "cluster", "--name", d.Name}, d.Env)
	if exErr != nil {
		return exErr
	}
	return delErr
}
