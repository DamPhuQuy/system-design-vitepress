package benchmark

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func makeReport(p95Changes, tpLosses []float64, correct any) map[string]any {
	pairs := make([]any, 0, len(p95Changes))
	for i := range p95Changes {
		scanP95 := 100.0
		scanRate := 1000.0
		pairs = append(pairs, map[string]any{
			"pair":    i + 1,
			"correct": correct,
			"scan": map[string]any{
				"arm": "scan", "queries": 100, "result_digest": strings.Repeat("a", 64),
				"p95_us": scanP95, "throughput_per_s": scanRate,
			},
			"indexed": map[string]any{
				"arm": "indexed", "queries": 100, "result_digest": strings.Repeat("a", 64),
				"p95_us": scanP95 * (1 + p95Changes[i]/100.0), "throughput_per_s": scanRate * (1 - tpLosses[i]/100.0),
			},
		})
	}
	return map[string]any{
		"format_version": 1,
		"pairs":          pairs,
		"settings": map[string]any{
			"pairs": len(pairs), "queries_per_run": 100, "correctness_checked": true,
		},
	}
}

func zeros(n int) []float64 { return make([]float64, n) }

func TestUnverifiedAndMalformedCannotPass(t *testing.T) {
	d := makeReport(zeros(6), zeros(6), true)
	d["settings"].(map[string]any)["correctness_checked"] = false
	if st, _, _ := Evaluate(d); st != "INCONCLUSIVE" {
		t.Fatalf("got %s", st)
	}
	delete(d, "settings")
	if st, _, _ := Evaluate(d); st != "INCONCLUSIVE" {
		t.Fatalf("got %s", st)
	}
	badCases := []struct {
		field string
		val   any
	}{
		{"result_digest", "unknown"},
		{"p95_us", true},
		{"throughput_per_s", "100"},
		{"p95_us", math.Inf(1)},
		{"p95_us", math.NaN()},
		{"arm", "swapped"},
	}
	for _, bc := range badCases {
		r := makeReport(zeros(6), zeros(6), true)
		p0 := r["pairs"].([]any)[0].(map[string]any)
		p0["scan"].(map[string]any)[bc.field] = bc.val
		p0["indexed"].(map[string]any)[bc.field] = bc.val
		if st, _, _ := Evaluate(r); st != "INCONCLUSIVE" {
			t.Fatalf("%s=%v got %s", bc.field, bc.val, st)
		}
	}
}

func TestThroughputLoss(t *testing.T) {
	if st, _, _ := Evaluate(makeReport(zeros(6), []float64{10, 10, 10, 10, 10, 10}, true)); st != "REGRESSION" {
		t.Fatalf("got %s", st)
	}
}

func TestMissingOrInvalid(t *testing.T) {
	for _, tc := range []struct {
		k string
		v any
	}{
		{"pair", 2},
		{"correct", nil},
		{"scan", map[string]any{"p95_us": math.NaN(), "throughput_per_s": 1}},
	} {
		r := makeReport(zeros(6), zeros(6), true)
		r["pairs"].([]any)[0].(map[string]any)[tc.k] = tc.v
		if st, _, _ := Evaluate(r); st != "INCONCLUSIVE" {
			t.Fatalf("%s got %s", tc.k, st)
		}
	}
}

func TestSampleJsonDigestAndCount(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "sample.json"))
	if err != nil {
		t.Fatal(err)
	}
	var data map[string]any
	if err := json.Unmarshal(raw, &data); err != nil {
		t.Fatal(err)
	}
	if st, _, _ := Evaluate(data); st != "PASS" {
		t.Fatalf("sample.json expected PASS got %s", st)
	}
	scan := data["pairs"].([]any)[0].(map[string]any)["scan"].(map[string]any)
	scan["result_digest"] = strings.Repeat("0", 64)
	if st, _, _ := Evaluate(data); st != "REGRESSION" {
		t.Fatalf("got %s", st)
	}
	scan["queries"] = 0
	if st, _, _ := Evaluate(data); st != "INCONCLUSIVE" {
		t.Fatalf("got %s", st)
	}
}

func TestDecisionBranches(t *testing.T) {
	if st, _, _ := Evaluate(makeReport([]float64{0, 1, 0, -1, 1, 0}, []float64{0, 1, -1, 0, 1, 0}, true)); st != "PASS" {
		t.Fatalf("expected PASS got %s", st)
	}
	if st, _, _ := Evaluate(makeReport([]float64{9, 10, 11, 10, 9, 10}, zeros(6), true)); st != "REGRESSION" {
		t.Fatalf("expected REGRESSION got %s", st)
	}
	if st, _, _ := Evaluate(makeReport([]float64{0, 2, 4, 6, 8, 10}, zeros(6), true)); st != "INCONCLUSIVE" {
		t.Fatalf("expected INCONCLUSIVE got %s", st)
	}
	if st, _, _ := Evaluate(makeReport(zeros(6), zeros(6), false)); st != "REGRESSION" {
		t.Fatalf("expected REGRESSION got %s", st)
	}
	if st, _, _ := Evaluate(makeReport(zeros(4), zeros(4), true)); st != "INCONCLUSIVE" {
		t.Fatalf("expected INCONCLUSIVE got %s", st)
	}
}
