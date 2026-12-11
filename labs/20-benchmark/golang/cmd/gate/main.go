package main

import (
	"fmt"
	"os"
	"encoding/json"

	benchmark "system-design-labs/20-benchmark/golang"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: gate <results.json>")
		os.Exit(2)
	}
	raw, err := os.ReadFile(os.Args[1])
	if err != nil {
		fmt.Printf("INCONCLUSIVE: cannot read benchmark report: %v\n", err)
		os.Exit(2)
	}
	var report any
	if err := json.Unmarshal(raw, &report); err != nil {
		fmt.Printf("INCONCLUSIVE: cannot read benchmark report: %v\n", err)
		os.Exit(2)
	}
	status, reason, intervals := benchmark.Evaluate(report)
	fmt.Printf("%s: %s\n", status, reason)
	for _, k := range []string{"p95_change_percent", "throughput_loss_percent"} {
		if iv := intervals[k]; iv != nil {
			fmt.Printf("  %s: mean %.2f%%, 95%% CI [%.2f%%, %.2f%%]\n", k, iv.Mean, iv.Low, iv.High)
		}
	}
	fmt.Println("  Margins: p95 regression <= 5%; throughput loss <= 5%.")
	switch status {
	case "PASS":
		os.Exit(0)
	case "REGRESSION":
		os.Exit(1)
	default:
		os.Exit(2)
	}
}
