package main

import (
	"fmt"
	"os"

	"system-design-labs/common/golang/sqlite"
)

type ev struct {
	site          string
	slot, flag    int64
	received      int64
}

func require(ok bool, msg string) {
	if !ok {
		panic(msg)
	}
}

func load(db *sqlite.DB, scope string, e ev) string {
	require(e.site == scope, "wrong site")
	require(e.flag == 0 || e.flag == 1, "unknown label")
	sched, ok, _ := db.QueryOne("SELECT due FROM expected WHERE site=? AND slot=?", e.site, e.slot)
	require(ok, "unscheduled")
	require(e.received >= sched.Int(0), "invalid clock")
	_, _ = db.Exec("BEGIN")
	inserted, err := db.Exec("INSERT INTO observed VALUES(?,?,?,?) ON CONFLICT(site,slot) DO NOTHING",
		e.site, e.slot, e.flag, e.received)
	if err != nil {
		_, _ = db.Exec("ROLLBACK")
		panic(err)
	}
	if inserted == 0 {
		prior, _, _ := db.QueryOne("SELECT flag FROM observed WHERE site=? AND slot=?", e.site, e.slot)
		if prior.Int(0) != e.flag {
			_, _ = db.Exec("ROLLBACK")
			panic("conflicting replay")
		}
	}
	_, _ = db.Exec("COMMIT")
	if inserted > 0 {
		return "new"
	}
	return "duplicate"
}

type counts struct {
	expected, issues, missing, late, timely, alerts, useful int
}

func measure(db *sqlite.DB, site string) counts {
	rows, _ := db.Query(`
		SELECT e.truth, o.flag, o.first_seen-e.due
		FROM expected e LEFT JOIN observed o USING(site,slot)
		WHERE e.site=?`, site)
	var c counts
	for _, r := range rows {
		truth := int(r.Int(0))
		c.expected++
		c.issues += truth
		if r.IsNull(2) {
			c.missing++
		} else if r.Int(2) > 60 {
			c.late++
		} else {
			flag := int(r.Int(1))
			c.timely++
			c.alerts += flag
			c.useful += truth * flag
		}
	}
	return c
}

func ratio(n, d int) string {
	if d == 0 {
		return "undefined"
	}
	return fmt.Sprintf("%d/%d = %.1f%%", n, d, 100*float64(n)/float64(d))
}

func report(site string, c counts) {
	fmt.Printf("%s timely %s late %d missing %d precision %s workflow recall %s\n",
		site, ratio(c.timely, c.expected), c.late, c.missing, ratio(c.useful, c.alerts), ratio(c.useful, c.issues))
}

func main() {
	if len(os.Args) != 2 || (os.Args[1] != "normal" && os.Args[1] != "link" && os.Args[1] != "drift") {
		fmt.Fprintln(os.Stderr, "usage: pilot <normal|link|drift>")
		os.Exit(1)
	}
	mode := os.Args[1]
	db, err := sqlite.Open(":memory:")
	if err != nil {
		panic(err)
	}
	defer db.Close()
	_ = db.ExecScript(`
		CREATE TABLE expected(site TEXT, slot INTEGER, due INTEGER, truth INTEGER, PRIMARY KEY(site,slot));
		CREATE TABLE observed(site TEXT, slot INTEGER, flag INTEGER, first_seen INTEGER, PRIMARY KEY(site,slot));
	`)
	var events []ev
	for _, site := range []string{"A", "B"} {
		for i := int64(0); i < 100; i++ {
			due := 120 * i
			var issue int64
			if i%10 == 0 {
				issue = 1
			}
			flag := issue
			if mode == "drift" && site == "B" {
				if i%10 == 1 {
					flag = 1
				} else {
					flag = 0
				}
			}
			_, _ = db.Exec("INSERT INTO expected VALUES(?,?,?,?)", site, i, due, issue)
			delay := int64(10)
			if mode == "link" && site == "B" {
				if i >= 30 && i < 35 {
					continue
				}
				if i >= 10 && i < 30 {
					delay += (30 - i) * 120
				}
			}
			events = append(events, ev{site, i, flag, due + delay})
			if i%5 == 0 {
				events = append(events, ev{site, i, flag, due + delay + 1})
			}
		}
	}
	// Sort by received timestamp
	for i := 0; i < len(events); i++ {
		for j := i + 1; j < len(events); j++ {
			if events[j].received < events[i].received {
				events[i], events[j] = events[j], events[i]
			}
		}
	}
	cnt := map[string]int{}
	for _, e := range events {
		cnt[load(db, e.site, e)]++
	}
	fmt.Println(mode, cnt)
	var totals counts
	for _, site := range []string{"A", "B"} {
		c := measure(db, site)
		report(site, c)
		totals.expected += c.expected
		totals.issues += c.issues
		totals.missing += c.missing
		totals.late += c.late
		totals.timely += c.timely
		totals.alerts += c.alerts
		totals.useful += c.useful
	}
	report("fleet", totals)
	require(totals.expected == 200, "lost denominator")
	require(cnt["new"] == totals.timely+totals.late, "count mismatch")
	exp := map[string][4]int{
		"normal": {200, 0, 0, 20},
		"link":   {175, 20, 5, 17},
		"drift":  {200, 0, 0, 10},
	}[mode]
	require([4]int{totals.timely, totals.late, totals.missing, totals.useful} == exp, "unexpected outcomes")

	before, _ := db.Query("SELECT site,slot,flag,first_seen FROM observed ORDER BY site,slot")
	for _, tc := range []struct {
		scope  string
		e      ev
		reason string
	}{
		{"B", ev{"A", 0, 1, 12}, "wrong site"},
		{"A", ev{"A", 0, 0, 12}, "conflicting replay"},
		{"A", ev{"A", 100, 1, 13000}, "unscheduled"},
		{"A", ev{"A", 2, 1, 1}, "invalid clock"},
		{"A", ev{"A", 3, 3, 370}, "unknown label"},
	} {
		func() {
			defer func() {
				r := recover()
				require(r != nil && fmt.Sprint(r) == tc.reason, fmt.Sprintf("wrong rejection: %v", r))
			}()
			load(db, tc.scope, tc.e)
		}()
	}
	after, _ := db.Query("SELECT site,slot,flag,first_seen FROM observed ORDER BY site,slot")
	require(fmt.Sprint(before) == fmt.Sprint(after), "bad request changed state")
	fmt.Println("five rejection checks passed")
}
