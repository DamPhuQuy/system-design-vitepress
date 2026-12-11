package k8s

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func makeSnap() Snapshot {
	tmpl := map[string]any{"containers": []any{map[string]any{"readinessProbe": map[string]any{"httpGet": map[string]any{"path": "/ready"}}}}}
	deployment := map[string]any{
		"metadata": map[string]any{"generation": 2, "annotations": map[string]any{"deployment.kubernetes.io/revision": "1"}},
		"status":   map[string]any{"observedGeneration": 2, "readyReplicas": 2, "availableReplicas": 2, "updatedReplicas": 2},
		"spec":     map[string]any{"replicas": 2, "template": map[string]any{"spec": tmpl}},
	}
	pods := map[string]any{"items": []any{
		map[string]any{"metadata": map[string]any{"name": "a"}, "spec": tmpl, "status": map[string]any{"phase": "Running", "conditions": []any{map[string]any{"type": "Ready", "status": "True"}}}},
		map[string]any{"metadata": map[string]any{"name": "b"}, "spec": tmpl, "status": map[string]any{"phase": "Running", "conditions": []any{map[string]any{"type": "Ready", "status": "True"}}}},
	}}
	slices := map[string]any{"items": []any{
		map[string]any{"endpoints": []any{map[string]any{"targetRef": map[string]any{"name": "a"}, "conditions": map[string]any{"ready": true}}}},
		map[string]any{"endpoints": []any{map[string]any{"targetRef": map[string]any{"name": "b"}, "conditions": map[string]any{"ready": true}}}},
	}}
	return State(deployment, pods, slices, map[string]any{"spec": map[string]any{"selector": map[string]any{"app": "lab-api"}}})
}

func TestHealthAndFaultStages(t *testing.T) {
	s := makeSnap()
	checks := map[string]ProbeCheck{"local": {Status: 200}, "route": {Status: 200, Pod: "a"}}
	for _, st := range []string{"baseline", "undo", "repaired"} {
		if !Matches(st, s, checks) {
			t.Fatalf("%s should match", st)
		}
	}
	bad := s
	bad.Current = false
	if Matches("baseline", bad, checks) {
		t.Fatal("expected mismatch")
	}

	s.Updated = 1
	s.Template = "/missing"
	s.Pods["c"] = PodSummary{Phase: "Running", Ready: false, Probe: "/missing"}
	if Matches("broken-probe", s, checks) {
		t.Fatal("needs new_probe")
	}
	checks["new_probe"] = ProbeCheck{Status: 404, Pod: "c"}
	if !Matches("broken-probe", s, checks) {
		t.Fatal("expected broken-probe")
	}

	s2 := makeSnap()
	s2.Selector = "missing"
	s2.Destinations = nil
	checks2 := map[string]ProbeCheck{"local": {Status: 200}, "route": {Transport: "ConnectionRefusedError"}}
	if !Matches("broken-route", s2, checks2) {
		t.Fatal("expected broken-route")
	}
	checks2["local"] = ProbeCheck{Status: 404}
	if Matches("broken-route", s2, checks2) {
		t.Fatal("needs healthy listener")
	}
}

func TestWaitAndLifecycleGuards(t *testing.T) {
	s := makeSnap()
	d := NewDrill(nil, t.TempDir(), "unique")
	d.Sleep = func(time.Duration) {}
	calls := 0
	d.SnapFn = func() (Snapshot, error) {
		calls++
		if calls == 2 {
			return Snapshot{}, ErrFailure{Msg: "transient"}
		}
		return s, nil
	}
	d.ProbeFn = func(pod, host, port, path string) (ProbeCheck, error) {
		return ProbeCheck{Status: 200, Pod: "a"}, nil
	}
	if _, err := d.Wait("baseline"); err != nil {
		t.Fatal(err)
	}
	if calls != 4 {
		t.Fatalf("expected 4 calls, got %d", calls)
	}

	// Collision guard
	d2 := NewDrill(nil, t.TempDir(), "unique")
	callCount := 0
	d2.Runner = func(argv, env []string) (string, error) {
		callCount++
		return "unique", nil
	}
	if err := d2.Execute("api.yaml"); err == nil || callCount != 1 {
		t.Fatalf("expected collision abort")
	}

	// Scoped cleanup
	d3 := NewDrill(nil, t.TempDir(), "unique")
	d3.EventsFn = func() {}
	d3.ExerFn = func() error { return ErrFailure{Msg: "injected"} }
	var invocations [][]string
	d3.Runner = func(argv, env []string) (string, error) {
		invocations = append(invocations, argv)
		for _, kv := range env {
			if strings.HasPrefix(kv, "KUBECONFIG=") && kv != "KUBECONFIG="+d3.Cfg {
				t.Fatal("wrong kubeconfig")
			}
		}
		return "", nil
	}
	if err := d3.Execute("api.yaml"); err == nil {
		t.Fatal("expected injected failure")
	}
	last := invocations[len(invocations)-1]
	if strings.Join(last, " ") != "kind delete cluster --name unique" {
		t.Fatalf("unexpected cleanup: %v", last)
	}

	// Remote docker refused
	_, err := LocalEnv(
		map[string]string{"DOCKER_HOST": "tcp://example.invalid"},
		func(string) (string, error) { return "/fake", nil },
		func([]string, []string) (string, error) { return "", errors.New("unused") },
	)
	if err == nil {
		t.Fatal("expected remote docker rejection")
	}
}

func TestLocalHTTPObserver(t *testing.T) {
	host, _ := os.Hostname()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" || r.URL.Path == "/ready" {
			w.WriteHeader(200)
		} else {
			w.WriteHeader(404)
		}
		_, _ = io.WriteString(w, host+"\n")
	}))
	for _, tc := range []struct {
		path string
		code int
	}{{"/", 200}, {"/ready", 200}, {"/missing", 404}} {
		resp, err := http.Get(srv.URL + tc.path)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != tc.code || strings.TrimSpace(string(body)) != host {
			t.Fatalf("bad response %d %s", resp.StatusCode, string(body))
		}
	}
	srv.Close()
	if _, err := http.Get(srv.URL + "/"); err == nil {
		t.Fatal("expected transport failure after close")
	}
	_ = json.Marshal
}
