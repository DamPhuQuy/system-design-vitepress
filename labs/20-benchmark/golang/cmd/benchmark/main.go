package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"math/rand"
	"os"
	"os/exec"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"
)

func makeWorkload(recordCount, queryCount int, seed int64) ([]string, []int) {
	rng := rand.New(rand.NewSource(seed))
	records := make([]string, recordCount)
	for i := 0; i < recordCount; i++ {
		records[i] = fmt.Sprintf("%06d|Paper %06d|campus-%d", i, i, i%17)
	}
	hotCount := max(1, recordCount/10)
	keys := make([]int, queryCount)
	for i := 0; i < queryCount; i++ {
		if rng.Float64() < 0.8 {
			keys[i] = rng.Intn(hotCount)
		} else if rng.Float64() < 0.05 {
			keys[i] = recordCount + rng.Intn(max(1, recordCount/20))
		} else {
			keys[i] = rng.Intn(recordCount)
		}
	}
	return records, keys
}

func scanLookup(records []string, wanted int) []string {
	for _, row := range records {
		i1 := strings.IndexByte(row, '|')
		idStr := row[:i1]
		if n, _ := strconv.Atoi(idStr); n == wanted {
			i2 := strings.IndexByte(row[i1+1:], '|') + i1 + 1
			return []string{idStr, row[i1+1 : i2], row[i2+1:]}
		}
	}
	return nil
}

func indexedLookup(index map[string]string, wanted int) []string {
	row, ok := index[fmt.Sprintf("%06d", wanted)]
	if !ok {
		return nil
	}
	i1 := strings.IndexByte(row, '|')
	i2 := strings.IndexByte(row[i1+1:], '|') + i1 + 1
	return []string{row[:i1], row[i1+1 : i2], row[i2+1:]}
}

func nearestRank(values []int64, q int) int64 {
	ordered := append([]int64(nil), values...)
	sort.Slice(ordered, func(i, j int) bool { return ordered[i] < ordered[j] })
	idx := max(0, (q*len(ordered)+99)/100-1)
	return ordered[idx]
}

func runArm(arm string, records []string, keys []int) map[string]any {
	tSetup := time.Now()
	var index map[string]string
	if arm == "indexed" {
		index = make(map[string]string, len(records))
		for _, row := range records {
			i1 := strings.IndexByte(row, '|')
			index[row[:i1]] = row
		}
	}
	setupMs := float64(time.Since(tSetup).Nanoseconds()) / 1e6

	warm := min(100, len(keys))
	for _, k := range keys[:warm] {
		if arm == "scan" {
			scanLookup(records, k)
		} else {
			indexedLookup(index, k)
		}
	}

	durations := make([]int64, len(keys))
	results := make([][]string, len(keys))
	wallStart := time.Now()
	for i, k := range keys {
		t0 := time.Now()
		if arm == "scan" {
			results[i] = scanLookup(records, k)
		} else {
			results[i] = indexedLookup(index, k)
		}
		durations[i] = time.Since(t0).Nanoseconds()
	}
	wallMs := max(1e-6, float64(time.Since(wallStart).Nanoseconds())/1e6)
	rawRes, _ := json.Marshal(results)
	sum := sha256.Sum256(rawRes)
	return map[string]any{
		"arm":              arm,
		"queries":          len(keys),
		"setup_ms":         setupMs,
		"p95_us":           float64(nearestRank(durations, 95)) / 1000.0,
		"throughput_per_s": float64(len(keys)) / (wallMs / 1000.0),
		"cpu_ms":           wallMs,
		"result_digest":    hex.EncodeToString(sum[:]),
	}
}

func main() {
	pairs := flag.Int("pairs", 12, "independent child-process pairs")
	queries := flag.Int("queries", 3000, "queries per arm")
	records := flag.Int("records", 500, "catalog size")
	seed := flag.Int64("seed", 4817, "seed")
	outPath := flag.String("out", "results.json", "output JSON file")
	worker := flag.String("worker", "", "internal worker mode")
	flag.Parse()

	if *pairs < 1 || *queries < 100 || *records < 1 {
		panic("pairs and records must be positive; queries must be at least 100")
	}
	if *worker != "" {
		recs, ks := makeWorkload(*records, *queries, *seed)
		b, _ := json.Marshal(runArm(*worker, recs, ks))
		fmt.Println(string(b))
		return
	}

	exe, err := os.Executable()
	if err != nil {
		panic(err)
	}
	rng := rand.New(rand.NewSource(*seed + 991))
	pairList := make([]map[string]any, 0, *pairs)
	for p := 0; p < *pairs; p++ {
		order := []string{"scan", "indexed"}
		if rng.Intn(2) == 1 {
			order = []string{"indexed", "scan"}
		}
		arms := map[string]map[string]any{}
		for _, arm := range order {
			raw, err := exec.Command(exe,
				"--worker", arm,
				"--records", strconv.Itoa(*records),
				"--queries", strconv.Itoa(*queries),
				"--seed", strconv.FormatInt(*seed+int64(p), 10),
			).Output()
			if err != nil {
				panic(err)
			}
			var res map[string]any
			if err := json.Unmarshal(raw, &res); err != nil {
				panic(err)
			}
			arms[arm] = res
		}
		if arms["scan"]["result_digest"] != arms["indexed"]["result_digest"] {
			panic(fmt.Sprintf("correctness mismatch in pair %d", p+1))
		}
		pairList = append(pairList, map[string]any{
			"pair": p + 1, "order": order, "scan": arms["scan"], "indexed": arms["indexed"], "correct": true,
		})
		fmt.Printf("pair %d/%d: order=%v; same results; p95 %.2f→%.2f us; throughput %.0f→%.0f/s\n",
			p+1, *pairs, order,
			arms["scan"]["p95_us"], arms["indexed"]["p95_us"],
			arms["scan"]["throughput_per_s"], arms["indexed"]["throughput_per_s"])
	}
	report := map[string]any{
		"format_version": 1,
		"description":    "Synthetic in-memory lookup; per-pair arms run in fresh child processes.",
		"settings": map[string]any{
			"seed": *seed, "pairs": *pairs, "records": *records, "queries_per_run": *queries,
			"go": runtime.Version(), "record_shape": "id|title|campus",
			"hot_key_share": 0.8, "correctness_checked": true,
		},
		"pairs": pairList,
	}
	b, _ := json.MarshalIndent(report, "", "  ")
	if err := os.WriteFile(*outPath, append(b, '\n'), 0o644); err != nil {
		panic(err)
	}
	fmt.Println("wrote", *outPath)
}
