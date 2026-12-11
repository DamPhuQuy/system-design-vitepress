package benchmark

import (
	"fmt"
	"math"
	"regexp"
)

var t95 = []float64{
	0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
	2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080,
	2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042,
}

const (
	MinPairs                = 5
	MaxP95RegressionPercent = 5.0
	MaxThroughputLossPct    = 5.0
)

var hex64Re = regexp.MustCompile(`^[0-9a-f]{64}$`)

type Interval struct {
	Mean float64
	Low  float64
	High float64
}

func MeanInterval(values []float64) *Interval {
	n := len(values)
	if n < MinPairs {
		return nil
	}
	var sum float64
	for _, v := range values {
		sum += v
	}
	mean := sum / float64(n)
	var sq float64
	for _, v := range values {
		d := v - mean
		sq += d * d
	}
	sd := math.Sqrt(sq / float64(n-1))
	crit := 1.96
	if n-1 < len(t95) {
		crit = t95[n-1]
	}
	hw := crit * sd / math.Sqrt(float64(n))
	return &Interval{Mean: mean, Low: mean - hw, High: mean + hw}
}

func asInt(v any) (int, bool) {
	switch x := v.(type) {
	case int:
		return x, true
	case int64:
		return int(x), true
	case float64:
		if math.IsNaN(x) || math.IsInf(x, 0) || x != math.Trunc(x) {
			return 0, false
		}
		return int(x), true
	default:
		return 0, false
	}
}

func asNum(v any) (float64, bool) {
	switch x := v.(type) {
	case int:
		return float64(x), true
	case int64:
		return float64(x), true
	case float64:
		if math.IsNaN(x) || math.IsInf(x, 0) {
			return 0, false
		}
		return x, true
	default:
		return 0, false
	}
}

func Evaluate(report any) (string, string, map[string]*Interval) {
	empty := map[string]*Interval{}
	rep, ok := report.(map[string]any)
	if !ok {
		return "INCONCLUSIVE", "Expected a report object.", empty
	}
	rawPairs, ok := rep["pairs"].([]any)
	if !ok || len(rawPairs) == 0 {
		return "INCONCLUSIVE", "No paired runs are present.", empty
	}
	pairs := make([]map[string]any, 0, len(rawPairs))
	for _, rp := range rawPairs {
		p, ok := rp.(map[string]any)
		if !ok {
			return "INCONCLUSIVE", "Invalid pair.", empty
		}
		pairs = append(pairs, p)
	}
	for _, p := range pairs {
		if b, ok := p["correct"].(bool); ok && !b {
			return "REGRESSION", "Reported correctness failure.", empty
		}
	}
	for _, p := range pairs {
		if b, ok := p["correct"].(bool); !ok || !b {
			return "INCONCLUSIVE", "Missing correctness evidence.", empty
		}
	}
	seen := map[int]bool{}
	for _, p := range pairs {
		id, ok := asInt(p["pair"])
		if !ok || id < 1 || id > len(pairs) || seen[id] {
			return "INCONCLUSIVE", "Missing or duplicate pair number.", empty
		}
		seen[id] = true
	}
	fv, ok := asInt(rep["format_version"])
	if !ok || fv != 1 {
		return "INCONCLUSIVE", "Unsupported report format.", empty
	}
	settings, ok := rep["settings"].(map[string]any)
	if !ok {
		return "INCONCLUSIVE", "Missing settings.", empty
	}
	if cc, ok := settings["correctness_checked"].(bool); !ok || !cc {
		return "INCONCLUSIVE", "Missing confirmation of correctness checks.", empty
	}
	spairs, ok := asInt(settings["pairs"])
	if !ok || spairs != len(pairs) {
		return "INCONCLUSIVE", "Incomplete report.", empty
	}
	qpr, ok := asInt(settings["queries_per_run"])
	if !ok || qpr < 1 {
		return "INCONCLUSIVE", "Incomplete sample.", empty
	}

	p95Change := make([]float64, 0, len(pairs))
	tpLoss := make([]float64, 0, len(pairs))
	for _, p := range pairs {
		a, okA := p["scan"].(map[string]any)
		b, okB := p["indexed"].(map[string]any)
		if !okA || !okB {
			return "INCONCLUSIVE", "Missing arm.", empty
		}
		aq, okAq := asInt(a["queries"])
		bq, okBq := asInt(b["queries"])
		if !okAq || !okBq || aq != qpr || bq != qpr {
			return "INCONCLUSIVE", "Incomplete sample.", empty
		}
		for _, spec := range []struct {
			label string
			arm   map[string]any
		}{{"scan", a}, {"indexed", b}} {
			if lbl, ok := spec.arm["arm"].(string); !ok || lbl != spec.label {
				return "INCONCLUSIVE", "Arm label mismatch.", empty
			}
			dg, ok := spec.arm["result_digest"].(string)
			if !ok || !hex64Re.MatchString(dg) {
				return "INCONCLUSIVE", "Invalid result digest.", empty
			}
			if _, ok := asNum(spec.arm["p95_us"]); !ok {
				return "INCONCLUSIVE", "Expected numeric measurements.", empty
			}
			if _, ok := asNum(spec.arm["throughput_per_s"]); !ok {
				return "INCONCLUSIVE", "Expected numeric measurements.", empty
			}
		}
		if a["result_digest"] != b["result_digest"] {
			return "REGRESSION", "The correctness oracle failed in at least one pair.", empty
		}
		aP95, _ := asNum(a["p95_us"])
		bP95, _ := asNum(b["p95_us"])
		aRate, _ := asNum(a["throughput_per_s"])
		bRate, _ := asNum(b["throughput_per_s"])
		if !(aP95 > 0 && bP95 > 0 && aRate > 0 && bRate > 0) {
			return "INCONCLUSIVE", "Invalid or missing measurements: measurements must be positive.", empty
		}
		dp := 100.0 * (bP95 - aP95) / aP95
		dt := 100.0 * (aRate - bRate) / aRate
		if math.IsNaN(dp) || math.IsInf(dp, 0) || math.IsNaN(dt) || math.IsInf(dt, 0) {
			return "INCONCLUSIVE", "Invalid or missing measurements: nonfinite paired change.", empty
		}
		p95Change = append(p95Change, dp)
		tpLoss = append(tpLoss, dt)
	}
	if len(pairs) < MinPairs {
		return "INCONCLUSIVE", fmt.Sprintf("Need at least %d independent pairs; found %d.", MinPairs, len(pairs)), empty
	}
	p95CI := MeanInterval(p95Change)
	tpCI := MeanInterval(tpLoss)
	intervals := map[string]*Interval{
		"p95_change_percent":      p95CI,
		"throughput_loss_percent": tpCI,
	}
	if p95CI.Low > MaxP95RegressionPercent || tpCI.Low > MaxThroughputLossPct {
		return "REGRESSION", "At least one interval is wholly beyond its adverse-change margin.", intervals
	}
	if p95CI.High <= MaxP95RegressionPercent && tpCI.High <= MaxThroughputLossPct {
		return "PASS", "Both upper confidence bounds meet their non-inferiority margins.", intervals
	}
	return "INCONCLUSIVE", "At least one interval crosses its non-inferiority margin.", intervals
}
