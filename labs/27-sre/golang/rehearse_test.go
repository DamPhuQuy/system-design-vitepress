package sre

import (
	"math"
	"testing"
)

func TestSREDrill(t *testing.T) {
	audit, obs, _ := Replay("rollback")
	b := map[int]VisibleRow{}
	var a []VisibleRow
	for _, r := range obs {
		if r.Site == "B" {
			b[r.Minute] = r
		} else {
			a = append(a, r)
		}
	}
	if *b[64].Exact1hBurn >= Threshold || math.Abs(*b[65].Exact1hBurn-1000.0/60.0) > 1e-7 || *b[65].Exact5mBurn != 200 {
		t.Fatal("detection check failed")
	}
	if b[65].Revision != "r2" || b[66].Revision != "r1" {
		t.Fatal("revision check failed")
	}
	if b[66].EvidenceMissing || !b[67].EvidenceMissing || b[68].Exact5mBurn != nil ||
		b[68].UnverifiedSlots != 3000 || b[69].UnverifiedSlots != 0 || b[69].CumulativeBad != 1000 {
		t.Fatal("missing is unknown check failed")
	}
	if b[72].Decision != "verify recovery" || b[73].Decision != "service recovered, hold release" ||
		*b[73].Exact1hBurn <= Threshold || *b[73].Exact5mBurn != 0 {
		t.Fatal("recovery check failed")
	}
	if Summary(audit)["bad"].(int) != 1000 {
		t.Fatal("rollback bad mismatch")
	}
	waitAudit, _, _ := Replay("wait")
	if Summary(waitAudit)["bad"].(int) != 3000 {
		t.Fatal("wait bad mismatch")
	}
	for _, r := range a {
		if r.CumulativeBad != 0 || r.UnverifiedSlots != 0 {
			t.Fatal("site A nonzero")
		}
	}
	for _, site := range []string{"A", "B"} {
		sumDue, sumBad := 0, 0
		var last LedgerRow
		for _, r := range audit {
			if r.Site == site {
				sumDue += r.Due
				sumBad += r.Bad
				last = r
			}
		}
		if sumDue != last.CumulativeDue || sumBad != last.CumulativeBad {
			t.Fatal("accounting mismatch")
		}
	}
}
