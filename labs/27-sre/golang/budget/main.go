package main

import (
	"fmt"
)

type BudgetDecision struct {
	Status string
	Low    int
	High   int
	HasInt bool
}

func decision(total, bad, unknown, forecast, reserve int, blocked bool) BudgetDecision {
	if total < 0 || bad < 0 || unknown < 0 || forecast < 0 || reserve < 0 || bad+unknown > total {
		panic("invalid counts")
	}
	if total == 0 {
		if blocked {
			return BudgetDecision{Status: "contain"}
		}
		return BudgetDecision{Status: "no evidence"}
	}
	limit := total / 1000
	low, high := limit-bad-unknown, limit-bad
	if blocked {
		return BudgetDecision{"contain", low, high, true}
	}
	if high <= 0 || high < forecast+reserve {
		return BudgetDecision{"hold", low, high, true}
	}
	if low <= 0 || low < forecast+reserve {
		return BudgetDecision{"resolve unknowns", low, high, true}
	}
	return BudgetDecision{"review limited rollout", low, high, true}
}

func require(ok bool, msg string) {
	if !ok {
		panic(msg)
	}
}

func main() {
	const n = 2_400_000
	require(decision(n, 2140, 180, 60, 40, false) == BudgetDecision{"resolve unknowns", 80, 260, true}, "case 1")
	require(decision(n, 2140, 30, 60, 40, false) == BudgetDecision{"review limited rollout", 230, 260, true}, "case 2")
	require(decision(n, 2401, 0, 0, 0, false) == BudgetDecision{"hold", -1, -1, true}, "case 3")
	require(decision(n, 0, 0, 0, 0, true).Status == "contain", "case 4")
	require(decision(999, 0, 0, 0, 0, false).Status == "hold", "case 5")
	require(decision(0, 0, 0, 0, 0, false).Status == "no evidence", "case 6")
	require(decision(0, 0, 0, 0, 0, true).Status == "contain", "case 7")
	fmt.Println("Seven policy checks passed.")
}
