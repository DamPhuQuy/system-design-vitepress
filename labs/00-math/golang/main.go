package main

import (
	"fmt"
	"math"
	"math/big"
)

func isClose(a, b float64) bool {
	if a == b {
		return true
	}
	if math.IsNaN(a) || math.IsNaN(b) || math.IsInf(a, 0) || math.IsInf(b, 0) {
		return false
	}
	return math.Abs(a-b) <= math.Max(1e-7*math.Max(math.Abs(a), math.Abs(b)), 1e-9)
}

func check(ch int, value, expected float64, unit string) {
	if !isClose(value, expected) {
		panic(fmt.Sprintf("mismatch ch=%d: got %v expected %v", ch, value, expected))
	}
	fmt.Printf("%2d  %12.5f  %s\n", ch, value, unit)
}

func drain(backlog, fresh, capacity float64) float64 {
	if math.Min(backlog, math.Min(fresh, capacity)) < 0 {
		panic("negative workload")
	}
	if backlog == 0 {
		return 0
	}
	if capacity > fresh {
		return backlog / (capacity - fresh)
	}
	return math.Inf(1)
}

func allowance(total int64, target *big.Rat, bad, unresolved int64) (int64, int64) {
	tf, _ := target.Float64()
	if !(tf >= 0 && tf <= 1 && bad >= 0 && unresolved >= 0 && bad+unresolved <= total) {
		panic("invalid population")
	}
	oneMinus := new(big.Rat).Sub(big.NewRat(1, 1), target)
	prod := new(big.Rat).Mul(oneMinus, big.NewRat(total, 1))
	limit := new(big.Int).Quo(prod.Num(), prod.Denom()).Int64()
	return limit - bad - unresolved, limit - bad
}

func main() {
	check(0, float64(14+6)/10, 2, "average CPU cores")
	check(1, 975.0/1000, .975, "lower possible success")
	check(1, float64(975+15)/1000, .990, "upper possible success")
	check(2, 6*.60/.009, 400, "actions/s under CPU target")
	check(3, 80-math.Log(.01)/.1, 126.05170186, "required service rate/s in M/M/1")
	check(4, 2*8.0/40, .4, "minimum transfer seconds")
	check(5, 24+2, 26, "hours of retry recognition")
	check(6, (5-1)*90-320, 40, "spare useful requests/s")
	check(7, 1-(600.0/30)/(12000.0/30), .95, "page visit reduction")
	check(8, drain(900, 25, 40), 60, "replica catch-up seconds")
	check(9, .18*5000-700, 200, "excess writes/s at hot owner")
	check(10, 1-300.0/2000, .85, "minimum hit fraction")
	check(11, (60+12000.0/300)/.8, 125, "attempts/s to meet deadline")
	check(12, 8*750*500*8/1e6, 24, "payload Mbit/s")
	check(13, 30-18, 12, "minutes of exposure")
	check(13, 60+5-30, 35, "minutes of interruption")
	check(14, .05*.08+.95*.002, .0059, "aggregate error fraction")
	check(15, 1-math.Pow(.98, 50), .6358303199, "chance of at least one trace")
	check(16, float64(1+9)/float64(10+990), .01, "fleet failure fraction")
	check(17, 9000/(4-1.5), 3600, "seconds to reserve")
	denom := new(big.Rat).Mul(new(big.Rat).Sub(big.NewRat(1, 1), big.NewRat(999, 1000)), big.NewRat(1_000_000, 1))
	share, _ := new(big.Rat).Quo(big.NewRat(80, 1), denom).Float64()
	check(18, share, .08, "budget share consumed")
	check(19, math.Ceil(math.Log(.05)/math.Log1p(-.01)), 299, "independent trials under stated risk")
	check(20, 1-160.0/200, .20, "latency reduction")
	check(21, 9120.0/(10000-400), .95, "success per start")
	check(21, 9120.0/10000, .912, "success per scheduled action")
	check(22, 1000.0*180/900000, .20, "first cost per thousand")
	check(22, 1000.0*160/640000, .25, "second cost per thousand")
	check(23, 180.0/3-15, 45, "minutes before planned drain")
	check(24, math.Ceil((500+240000.0/900)/.90), 852, "whole attempts/s required")
	check(25, float64((120-20)/11), 9, "connections per Pod")
	check(26, 2.0/20, .1, "change fail rate")
	check(26, 4.0/20, .2, "deployment rework rate")
	check(27, 42/(50*9.0/60-1.5), 7, "weeks to labor payback")
	check(28, 2000*1.5/60, 50, "staff hours/month before upkeep")
	check(29, 75.0/(75+20+5), .75, "timely fraction")
	check(29, 7.0/10, .7, "workflow recall")

	if !math.IsInf(drain(1, 2, 2), 1) || drain(0, 2, 2) != 0 {
		panic("boundary cases")
	}
	lo, hi := allowance(2400000, big.NewRat(999, 1000), 2140, 180)
	if lo != 80 || hi != 260 {
		panic("budget interval")
	}
	lo2, hi2 := allowance(999, big.NewRat(999, 1000), 1, 0)
	if lo2 != -1 || hi2 != -1 {
		panic("overspend must remain visible")
	}
	if !(1-math.Pow(.99, 298) < .95 && .95 <= 1-math.Pow(.99, 299)) {
		panic("threshold check")
	}
	fmt.Println("All examples and boundary checks passed. Model assumptions still require evidence.")
}
