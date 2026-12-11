package main

import (
	"fmt"

	"system-design-labs/common/golang/sqlite"
)

func apply(db *sqlite.DB, tenant, ticket string, rev int64, category *string) string {
	_, _ = db.Exec("BEGIN")
	old, ok, err := db.QueryOne("SELECT rev, category FROM current_case WHERE tenant=? AND ticket=?", tenant, ticket)
	if err != nil {
		_, _ = db.Exec("ROLLBACK")
		panic(err)
	}
	if ok && rev < old.Int(0) {
		_, _ = db.Exec("COMMIT")
		return "stale"
	}
	if ok && rev == old.Int(0) {
		oldCat, hasCat := old.OptStr(1)
		same := (!hasCat && category == nil) || (hasCat && category != nil && oldCat == *category)
		if same {
			_, _ = db.Exec("COMMIT")
			return "duplicate"
		}
		_, _ = db.Exec("INSERT OR IGNORE INTO conflict VALUES(?,?,?)", tenant, ticket, rev)
		_, _ = db.Exec("COMMIT")
		return "investigate"
	}
	var catArg any
	if category != nil {
		catArg = *category
	}
	_, err = db.Exec(`INSERT INTO current_case VALUES(?,?,?,?)
		ON CONFLICT(tenant,ticket) DO UPDATE SET rev=excluded.rev, category=excluded.category`,
		tenant, ticket, rev, catArg)
	if err != nil {
		_, _ = db.Exec("ROLLBACK")
		panic(err)
	}
	_, _ = db.Exec("COMMIT")
	return "applied"
}

func sp(s string) *string { return &s }

func main() {
	db, err := sqlite.Open(":memory:")
	if err != nil {
		panic(err)
	}
	defer db.Close()
	if err := db.ExecScript(`
		CREATE TABLE current_case(
		    tenant TEXT, ticket TEXT, rev INTEGER NOT NULL, category TEXT,
		    PRIMARY KEY(tenant, ticket));
		CREATE TABLE conflict(
		    tenant TEXT, ticket TEXT, rev INTEGER NOT NULL,
		    PRIMARY KEY(tenant, ticket, rev));
	`); err != nil {
		panic(err)
	}
	events := []struct {
		tenant, ticket string
		rev            int64
		cat            *string
	}{
		{"east", "007", 3, sp("course")},
		{"west", "007", 1, sp("billing")},
		{"east", "007", 3, sp("course")},
		{"west", "007", 1, sp("course")},
		{"east", "007", 5, nil},
		{"east", "007", 4, sp("course")},
	}
	results := make([]string, 0, len(events))
	for _, e := range events {
		results = append(results, apply(db, e.tenant, e.ticket, e.rev, e.cat))
	}
	rows, _ := db.Query("SELECT tenant, ticket, rev, category FROM current_case ORDER BY tenant")
	issues, _ := db.Query("SELECT tenant, ticket, rev FROM conflict")
	fmt.Println(results)
	expected := []string{"applied", "applied", "duplicate", "investigate", "applied", "stale"}
	for i := range expected {
		if results[i] != expected[i] {
			panic("unexpected results")
		}
	}
	if len(rows) != 2 || rows[0].Str(0) != "east" || rows[0].Int(2) != 5 || !rows[0].IsNull(3) ||
		rows[1].Str(0) != "west" || rows[1].Int(2) != 1 || rows[1].Str(3) != "billing" {
		panic("unexpected rows")
	}
	if len(issues) != 1 || issues[0].Str(0) != "west" || issues[0].Str(1) != "007" || issues[0].Int(2) != 1 {
		panic("unexpected issues")
	}
}
