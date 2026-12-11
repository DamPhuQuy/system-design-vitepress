package sre

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
)

const Threshold = 14.4

type LedgerRow struct {
	Minute        int
	Site          string
	Revision      string
	Due           int
	Bad           int
	CumulativeDue int
	CumulativeBad int
}

type VisibleRow struct {
	Minute          int
	Site            string
	Revision        string
	CheckpointAgeS  int
	CumulativeDue   int
	CumulativeBad   int
	UnverifiedSlots int
	Exact5mBurn     *float64
	Exact1hBurn     *float64
	EvidenceMissing bool
	Decision        string
}

type ChangeRow struct {
	Minute   int
	Site     string
	Decision string
}

func burn(counts []*int, window int) *float64 {
	if len(counts) < window {
		return nil
	}
	sum := 0
	for _, v := range counts[len(counts)-window:] {
		if v == nil {
			return nil
		}
		sum += *v
	}
	val := float64(sum) / float64(1000*window) / 0.001
	return &val
}

func Replay(action string) ([]LedgerRow, []VisibleRow, []ChangeRow) {
	if action != "rollback" && action != "wait" {
		panic("invalid action: " + action)
	}
	var ledger []LedgerRow
	var visible []VisibleRow
	var changes []ChangeRow
	for _, site := range []string{"A", "B"} {
		var history []*int
		totalBad, verified, checkpoint, streak := 0, 0, 0, 0
		previous := "observe"
		withdrawn := false
		for t := 1; t <= 75; t++ {
			candidate := site == "B" && t >= 61 && !withdrawn
			rev := "r1"
			if candidate {
				rev = "r2"
			}
			bad := 0
			if candidate {
				bad = 200
			}
			totalBad += bad
			ledger = append(ledger, LedgerRow{t, site, rev, 1000, bad, 1000 * t, totalBad})
			reporting := !(site == "B" && t >= 66 && t <= 68)
			if reporting {
				history = nil
				for _, r := range ledger {
					if r.Site == site {
						v := r.Bad
						history = append(history, &v)
					}
				}
				checkpoint, verified = t, totalBad
			} else {
				history = append(history, nil)
			}
			age := (t - checkpoint) * 60
			unknown := (t - checkpoint) * 1000
			shortB, longB := burn(history, 5), burn(history, 60)
			fast := shortB != nil && longB != nil && min(*shortB, *longB) > Threshold
			if reporting && bad == 0 && !candidate {
				streak++
			} else {
				streak = 0
			}
			decision := "observe"
			if site == "B" && t >= 61 {
				if unknown > 0 {
					decision = "hold, verify independently"
				} else if fast && !withdrawn && action == "rollback" {
					decision = "withdraw r2 after this minute"
					withdrawn = true
				} else if fast && !withdrawn {
					decision = "page, no intervention in control"
				} else if !withdrawn {
					decision = "investigate canary"
				} else if streak >= 5 {
					decision = "service recovered, hold release"
				} else {
					decision = "verify recovery"
				}
			}
			visible = append(visible, VisibleRow{
				Minute: t, Site: site, Revision: rev, CheckpointAgeS: age,
				CumulativeDue: 1000 * checkpoint, CumulativeBad: verified,
				UnverifiedSlots: unknown, Exact5mBurn: shortB, Exact1hBurn: longB,
				EvidenceMissing: age > 90, Decision: decision,
			})
			if decision != previous {
				changes = append(changes, ChangeRow{t, site, decision})
			}
			previous = decision
		}
	}
	sort.Slice(ledger, func(i, j int) bool {
		if ledger[i].Minute != ledger[j].Minute {
			return ledger[i].Minute < ledger[j].Minute
		}
		return ledger[i].Site < ledger[j].Site
	})
	sort.Slice(visible, func(i, j int) bool {
		if visible[i].Minute != visible[j].Minute {
			return visible[i].Minute < visible[j].Minute
		}
		return visible[i].Site < visible[j].Site
	})
	sort.Slice(changes, func(i, j int) bool {
		if changes[i].Minute != changes[j].Minute {
			return changes[i].Minute < changes[j].Minute
		}
		return changes[i].Site < changes[j].Site
	})
	return ledger, visible, changes
}

func Summary(ledger []LedgerRow) map[string]any {
	var last LedgerRow
	for _, r := range ledger {
		if r.Site == "B" {
			last = r
		}
	}
	return map[string]any{
		"site":          "B",
		"eligible":      last.CumulativeDue,
		"bad":           last.CumulativeBad,
		"good":          last.CumulativeDue - last.CumulativeBad,
		"last_revision": last.Revision,
	}
}

func WriteCase(folder, action string) error {
	ledger, visible, changes := Replay(action)
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return err
	}
	writeCSV := func(name string, header []string, rows [][]string) error {
		f, err := os.Create(filepath.Join(folder, name))
		if err != nil {
			return err
		}
		defer f.Close()
		w := csv.NewWriter(f)
		_ = w.Write(header)
		_ = w.WriteAll(rows)
		return w.Error()
	}
	obsRows := make([][]string, 0, len(visible))
	for _, r := range visible {
		s5, s1 := "", ""
		if r.Exact5mBurn != nil {
			s5 = strconv.FormatFloat(*r.Exact5mBurn, 'g', -1, 64)
		}
		if r.Exact1hBurn != nil {
			s1 = strconv.FormatFloat(*r.Exact1hBurn, 'g', -1, 64)
		}
		obsRows = append(obsRows, []string{
			strconv.Itoa(r.Minute), r.Site, r.Revision, strconv.Itoa(r.CheckpointAgeS),
			strconv.Itoa(r.CumulativeDue), strconv.Itoa(r.CumulativeBad), strconv.Itoa(r.UnverifiedSlots),
			s5, s1, strconv.FormatBool(r.EvidenceMissing), r.Decision,
		})
	}
	_ = writeCSV("observer.csv", []string{"minute", "site", "revision", "checkpoint_age_s", "cumulative_due",
		"cumulative_bad", "unverified_slots", "exact_5m_burn", "exact_1h_burn", "evidence_missing", "decision"}, obsRows)
	ledRows := make([][]string, 0, len(ledger))
	for _, r := range ledger {
		ledRows = append(ledRows, []string{
			strconv.Itoa(r.Minute), r.Site, r.Revision, strconv.Itoa(r.Due),
			strconv.Itoa(r.Bad), strconv.Itoa(r.CumulativeDue), strconv.Itoa(r.CumulativeBad),
		})
	}
	_ = writeCSV("audit-after-replay.csv", []string{"minute", "site", "revision", "due", "bad", "cumulative_due", "cumulative_bad"}, ledRows)
	chRows := make([][]string, 0, len(changes))
	for _, c := range changes {
		chRows = append(chRows, []string{strconv.Itoa(c.Minute), c.Site, c.Decision})
	}
	_ = writeCSV("timeline.csv", []string{"minute", "site", "decision"}, chRows)
	b, _ := json.MarshalIndent(Summary(ledger), "", "  ")
	_ = os.WriteFile(filepath.Join(folder, "review.json"), append(b, '\n'), 0o644)
	fmt.Println("Read observer.csv first. Keep timeline.csv, audit-after-replay.csv and review.json closed until review.")
	return nil
}
