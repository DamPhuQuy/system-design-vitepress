package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"math"
	"math/big"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"system-design-labs/common/golang/sqlite"
)

type Rejected struct {
	Reason string
}

func (r Rejected) Error() string { return r.Reason }

func need(cond bool, reason string) {
	if !cond {
		panic(Rejected{Reason: reason})
	}
}

func check(cond bool, reason string) {
	if !cond {
		panic(reason)
	}
}

func shaHex(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func parseTable(payload []byte, fields string) [][]string {
	if !utf8.Valid(payload) {
		panic(Rejected{Reason: "encoding or quoting"})
	}
	r := csv.NewReader(bytes.NewReader(payload))
	r.FieldsPerRecord = -1
	all, err := r.ReadAll()
	if err != nil {
		panic(Rejected{Reason: "encoding or quoting"})
	}
	expected := strings.Fields(fields)
	need(len(all) > 0 && strings.Join(all[0], "\x00") == strings.Join(expected, "\x00"), "schema")
	rows := all[1:]
	for _, row := range rows {
		need(len(row) == len(expected), "column count")
	}
	return rows
}

type Manifest struct {
	Tenant   string `json:"tenant"`
	Sequence int    `json:"sequence"`
	Rows     int    `json:"rows"`
	Sha256   string `json:"sha256"`
}

func fixtureManifest(tenant string, seq int, payload []byte) Manifest {
	r := csv.NewReader(bytes.NewReader(payload))
	r.FieldsPerRecord = -1
	all, _ := r.ReadAll()
	return Manifest{Tenant: tenant, Sequence: seq, Rows: len(all) - 1, Sha256: shaHex(payload)}
}

var (
	reTerm = regexp.MustCompile(`^[0-9]{4}[AB]$`)
	reTkt  = regexp.MustCompile(`^[0-9]{3}$`)
	reRev  = regexp.MustCompile(`^[1-9][0-9]{0,8}$`)
	reCnt  = regexp.MustCompile(`^[0-9]{1,9}$`)
)

func setup(db *sqlite.DB) {
	check(db.ExecScript(`
		CREATE TABLE batch(tenant TEXT, seq INTEGER, digest TEXT, PRIMARY KEY(tenant, seq));
		CREATE TABLE ticket(tenant TEXT, term TEXT, id TEXT, rev INTEGER, team TEXT,
		                    PRIMARY KEY(tenant, term, id));
		CREATE TABLE config(tenant TEXT PRIMARY KEY, mode TEXT, generation INTEGER);
		INSERT INTO config VALUES ('east','manual',0), ('west','manual',0);
	`) == nil, "setup failed")
}

func ingest(db *sqlite.DB, scope string, m Manifest, payload []byte) (res map[string]int) {
	need(scope == "east" || scope == "west", "scope")
	need(scope == m.Tenant, "scope")
	need(m.Sequence > 0, "sequence")
	dg := shaHex(payload)
	need(dg == m.Sha256, "checksum")
	rows := parseTable(payload, "tenant term ticket revision action team")
	need(len(rows) == m.Rows, "row count")

	_, err := db.Exec("BEGIN IMMEDIATE")
	check(err == nil, "begin failed")
	committed := false
	defer func() {
		if !committed {
			_, _ = db.Exec("ROLLBACK")
		}
	}()

	existing, ok, _ := db.QueryOne("SELECT digest FROM batch WHERE tenant=? AND seq=?", scope, m.Sequence)
	if ok {
		need(existing.Str(0) == dg, "changed batch")
		_, _ = db.Exec("COMMIT")
		committed = true
		return map[string]int{"replayed_batch": 1}
	}
	lastRow, _, _ := db.QueryOne("SELECT coalesce(max(seq),0) FROM batch WHERE tenant=?", scope)
	need(m.Sequence == int(lastRow.Int(0))+1, "gap")

	counts := map[string]int{}
	for _, row := range rows {
		tenant, term, ticket, revision, action, team := row[0], row[1], row[2], row[3], row[4], row[5]
		need(tenant == scope, "foreign row")
		need(reTerm.MatchString(term) && reTkt.MatchString(ticket), "identity")
		need(reRev.MatchString(revision), "revision")
		need((action == "delete" && team == "") || (action == "upsert" && (team == "registrar" || team == "finance" || team == "advising")), "action")
		var valArg any
		if team != "" {
			valArg = team
		}
		rev, _ := strconv.ParseInt(revision, 10, 64)
		old, hasOld, _ := db.QueryOne("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?", tenant, term, ticket)
		if hasOld && rev < old.Int(0) {
			counts["stale"]++
			continue
		}
		if hasOld && rev == old.Int(0) {
			oldTeam, hasTeam := old.OptStr(1)
			need((!hasTeam && team == "") || (hasTeam && oldTeam == team), "revision conflict")
			counts["same_revision"]++
			continue
		}
		_, err := db.Exec(`INSERT INTO ticket VALUES (?,?,?,?,?) ON CONFLICT(tenant,term,id)
			DO UPDATE SET rev=excluded.rev,team=excluded.team`, tenant, term, ticket, rev, valArg)
		check(err == nil, "upsert ticket")
		counts["applied"]++
	}
	_, err = db.Exec("INSERT INTO batch VALUES (?,?,?)", scope, m.Sequence, dg)
	check(err == nil, "insert batch")
	_, err = db.Exec("COMMIT")
	check(err == nil, "commit")
	committed = true
	return counts
}

func readTicket(db *sqlite.DB, scope, tenant, term, ticket string) (int64, string, bool, bool) {
	need((scope == "east" || scope == "west") && scope == tenant, "scope")
	row, ok, _ := db.QueryOne("SELECT rev,team FROM ticket WHERE tenant=? AND term=? AND id=?", scope, term, ticket)
	if !ok {
		return 0, "", false, false
	}
	team, hasTeam := row.OptStr(1)
	return row.Int(0), team, hasTeam, true
}

func switchMode(db *sqlite.DB, scope string, expected int64, mode string) {
	need(mode == "manual" || mode == "shadow", "mode")
	n, _ := db.Exec("UPDATE config SET mode=?,generation=generation+1 WHERE tenant=? AND generation=?", mode, scope, expected)
	need(n == 1, "stale change")
}

func route(db *sqlite.DB, tenant, term, ticket string) string {
	modeRow, ok, _ := db.QueryOne("SELECT mode FROM config WHERE tenant=?", tenant)
	need(ok, "scope")
	_, _, hasTeam, found := readTicket(db, tenant, tenant, term, ticket)
	if !found || !hasTeam {
		return "unavailable"
	}
	if modeRow.Str(0) == "manual" {
		return "manual queue"
	}
	return "shadow only"
}

func ratPct(r *big.Rat) float64 {
	f, _ := r.Float64()
	return math.Round(f*10000) / 100
}

func score(payload []byte) map[string]any {
	cells := map[string][4]int64{}
	required := map[string]bool{"day:existing": true, "day:assisted": true, "night:existing": true, "night:assisted": true}
	for _, r := range parseTable(payload, "shift arm eligible opened good unknown") {
		key := r[0] + ":" + r[1]
		_, already := cells[key]
		need(required[key] && !already, "cohort identity")
		for _, v := range r[2:] {
			need(reCnt.MatchString(v), "counts")
		}
		n, _ := strconv.ParseInt(r[2], 10, 64)
		opened, _ := strconv.ParseInt(r[3], 10, 64)
		good, _ := strconv.ParseInt(r[4], 10, 64)
		unk, _ := strconv.ParseInt(r[5], 10, 64)
		need(n > 0 && opened <= n && good+unk <= n && (r[1] != "existing" || opened == 0), "denominator")
		cells[key] = [4]int64{n, opened, good, unk}
	}
	need(len(cells) == 4, "missing cohort")
	for _, arm := range []string{"existing", "assisted"} {
		d, ni := cells["day:"+arm], cells["night:"+arm]
		cells["all:"+arm] = [4]int64{d[0] + ni[0], d[1] + ni[1], d[2] + ni[2], d[3] + ni[3]}
	}
	output := map[string]any{}
	var reasons []string
	for _, shift := range []string{"day", "night", "all"} {
		ex := cells[shift+":existing"]
		as := cells[shift+":assisted"]
		n0, g0, u0 := ex[0], ex[2], ex[3]
		n1, opened, g1, u1 := as[0], as[1], as[2], as[3]
		low := new(big.Rat).Sub(big.NewRat(g1, n1), big.NewRat(g0+u0, n0))
		high := new(big.Rat).Sub(big.NewRat(g1+u1, n1), big.NewRat(g0, n0))
		thresh := big.NewRat(-3, 100)
		if shift == "all" {
			thresh = big.NewRat(5, 100)
		}
		if high.Cmp(thresh) < 0 {
			reasons = append(reasons, shift+" fails even in the best case")
		} else if low.Cmp(thresh) < 0 {
			reasons = append(reasons, shift+" has unresolved outcomes spanning the threshold")
		}
		output[shift] = map[string]any{
			"existing":  []int64{ex[0], ex[1], ex[2], ex[3]},
			"assisted":  []int64{as[0], as[1], as[2], as[3]},
			"reach_pct": ratPct(big.NewRat(opened, n1)),
			"delta_pp":  []float64{ratPct(low), ratPct(high)},
		}
	}
	rec := "REVIEW ONLY"
	if len(reasons) > 0 {
		rec = "HOLD"
	}
	return map[string]any{
		"recommendation": rec,
		"reasons":        reasons,
		"columns":        []string{"eligible", "opened", "good", "unknown"},
		"cohorts":        output,
	}
}

func dbSnapshot(db *sqlite.DB) string {
	b, _ := db.Query("SELECT tenant,seq,digest FROM batch ORDER BY rowid")
	t, _ := db.Query("SELECT tenant,term,id,rev,team FROM ticket ORDER BY rowid")
	c, _ := db.Query("SELECT tenant,mode,generation FROM config ORDER BY rowid")
	raw, _ := json.Marshal([]any{b, t, c})
	return string(raw)
}

func findFixtures() string {
	for _, cand := range []string{filepath.Join("28-fde", "fixtures"), filepath.Join("..", "fixtures")} {
		if _, err := os.Stat(filepath.Join(cand, "manifests.json")); err == nil {
			abs, _ := filepath.Abs(cand)
			return abs
		}
	}
	panic("fixtures not found")
}

func exercise(out string) {
	dataDir := findFixtures()
	mRaw, _ := os.ReadFile(filepath.Join(dataDir, "manifests.json"))
	var manifests map[string]Manifest
	check(json.Unmarshal(mRaw, &manifests) == nil, "manifests")
	east, _ := os.ReadFile(filepath.Join(dataDir, "east-1.csv"))
	west, _ := os.ReadFile(filepath.Join(dataDir, "west-1.csv"))
	second, _ := os.ReadFile(filepath.Join(dataDir, "east-2.csv"))
	cohort, _ := os.ReadFile(filepath.Join(dataDir, "cohorts.csv"))
	m1, mw, m2 := manifests["east-1.csv"], manifests["west-1.csv"], manifests["east-2.csv"]

	dbPath := filepath.Join(out, "site.db")
	db, err := sqlite.Open(dbPath)
	check(err == nil, "open db")
	setup(db)
	var events []map[string]any

	reject := func(reason string, fn func()) {
		before := dbSnapshot(db)
		func() {
			defer func() {
				r := recover()
				check(r != nil, "accepted invalid input: "+reason)
				rej, ok := r.(Rejected)
				if !ok {
					panic(r)
				}
				check(rej.Reason == reason, fmt.Sprintf("unexpected rejection: %s != %s", rej.Reason, reason))
			}()
			fn()
		}()
		check(before == dbSnapshot(db), "rejection changed local state")
		events = append(events, map[string]any{"rejected": reason, "state_unchanged": true})
	}

	reject("gap", func() { ingest(db, "east", m2, second) })
	reject("checksum", func() { ingest(db, "east", m1, east[:len(east)-12]) })
	m1BadRows := m1
	m1BadRows.Rows = 3
	reject("row count", func() { ingest(db, "east", m1BadRows, east) })
	reject("scope", func() { ingest(db, "west", m1, east) })

	for _, tc := range []struct {
		site string
		m    Manifest
		data []byte
	}{{"east", m1, east}, {"west", mw, west}} {
		c := ingest(db, tc.site, tc.m, tc.data)
		check(len(c) == 1 && c["applied"] == 2, "initial import")
	}

	reject("scope", func() { readTicket(db, "east", "west", "2026B", "007") })
	rev, team, hasTeam, found := readTicket(db, "west", "west", "2026B", "007")
	check(found && hasTeam && rev == 1 && team == "finance", "wrong tenant")
	altered := bytes.ReplaceAll(east, []byte("registrar"), []byte("advising"))
	reject("changed batch", func() { ingest(db, "east", fixtureManifest("east", 1, altered), altered) })

	for _, tc := range []struct{ reason, suffix string }{
		{"foreign row", "west,2026B,111,1,upsert,finance\n"},
		{"revision conflict", "east,2026B,008,2,upsert,finance\n"},
		{"action", "east,2026B,007,6,delete,finance\n"},
	} {
		broken := append(append([]byte(nil), second...), tc.suffix...)
		reject(tc.reason, func() { ingest(db, "east", fixtureManifest("east", 2, broken), broken) })
	}

	switchMode(db, "east", 0, "shadow")
	check(route(db, "east", "2026B", "008") == "shadow only", "shadow switch")
	res := ingest(db, "east", m2, second)
	check(res["applied"] == 2 && res["stale"] == 1 && res["same_revision"] == 1, "ordering")
	events = append(events, map[string]any{"east_batch_2": res})
	check(ingest(db, "east", m2, second)["replayed_batch"] == 1, "lost reply replay")

	lines := strings.Split(string(cohort), "\n")
	shortCohort := []byte(strings.Join(lines[:len(lines)-2], "\n"))
	reject("missing cohort", func() { score(shortCohort) })
	reject("denominator", func() { score(bytes.ReplaceAll(cohort, []byte("60,18,28,0"), []byte("60,18,28,55"))) })
	approve := bytes.ReplaceAll(cohort, []byte("60,18,28,0"), []byte("60,18,40,0"))
	check(score(approve)["recommendation"] == "REVIEW ONLY", "review condition")
	unclear := score(bytes.ReplaceAll(cohort, []byte("60,18,28,0"), []byte("60,18,28,12")))
	check(unclear["reasons"].([]string)[0] == "night has unresolved outcomes spanning the threshold", "uncertainty condition")
	outcome := score(cohort)
	check(outcome["reasons"].([]string)[0] == "night fails even in the best case", "expected night regression")

	switchMode(db, "east", 1, "manual")
	reject("stale change", func() { switchMode(db, "east", 1, "shadow") })
	_ = db.Close()

	ro, err := sqlite.OpenReadOnly("file:" + filepath.ToSlash(dbPath))
	check(err == nil, "open ro")
	defer ro.Close()
	r1, _, ht1, f1 := readTicket(ro, "east", "east", "2026B", "007")
	check(f1 && !ht1 && r1 == 5, "deletion lost")
	r2, tm2, ht2, f2 := readTicket(ro, "west", "west", "2026B", "007")
	check(f2 && ht2 && r2 == 1 && tm2 == "finance", "tenant changed")
	check(route(ro, "east", "2026B", "007") == "unavailable", "deleted item returned")
	check(route(ro, "east", "2026B", "008") == "manual queue", "fallback failed")
	cfgs, _ := ro.Query("SELECT tenant,mode,generation FROM config ORDER BY tenant")
	check(len(cfgs) == 2 && cfgs[0].Str(0) == "east" && cfgs[0].Str(1) == "manual" && cfgs[0].Int(2) == 2 &&
		cfgs[1].Str(0) == "west" && cfgs[1].Str(1) == "manual" && cfgs[1].Int(2) == 0, "unexpected rollout")
	events = append(events, map[string]any{"reopened_read_only": true, "manual_route": true, "deletion_preserved": true, "west_unchanged": true})

	pkgHashes := map[string]string{}
	entries, _ := os.ReadDir(dataDir)
	for _, e := range entries {
		if !e.IsDir() {
			b, _ := os.ReadFile(filepath.Join(dataDir, e.Name()))
			pkgHashes[e.Name()] = shaHex(b)
		}
	}
	evidence := map[string]any{
		"synthetic":           true,
		"package_sha256":      pkgHashes,
		"checks":              events,
		"decision":            outcome,
		"customer_acceptance": "unverified",
	}
	eb, _ := json.MarshalIndent(evidence, "", "  ")
	_ = os.WriteFile(filepath.Join(out, "decision.json"), append(eb, '\n'), 0o644)

	fmt.Println("FDE exercise passed. Expected expansion decision:", outcome["recommendation"])
	rejCount := 0
	for _, e := range events {
		if _, ok := e["rejected"]; ok {
			rejCount++
		}
	}
	fmt.Println("Rejected and verified unchanged:", rejCount)
	cohorts := outcome["cohorts"].(map[string]any)
	keys := make([]string, 0, len(cohorts))
	for k := range cohorts {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, shift := range keys {
		row := cohorts[shift].(map[string]any)
		fmt.Println(shift, "reach %", row["reach_pct"], "change in percentage points", row["delta_pp"])
	}
}

func main() {
	out := flag.String("out", "", "retain evidence in a new directory")
	scorePath := flag.String("score", "", "score a separate aggregate CSV")
	flag.Parse()
	if *scorePath != "" {
		raw, err := os.ReadFile(*scorePath)
		check(err == nil, "read score csv")
		var res map[string]any
		func() {
			defer func() {
				if r := recover(); r != nil {
					if rej, ok := r.(Rejected); ok {
						fmt.Fprintln(os.Stderr, rej.Reason)
						os.Exit(2)
					}
					panic(r)
				}
			}()
			res = score(raw)
		}()
		b, _ := json.MarshalIndent(res, "", "  ")
		fmt.Println(string(b))
		return
	}
	if *out != "" {
		check(os.Mkdir(*out, 0o700) == nil, "mkdir out")
		abs, _ := filepath.Abs(*out)
		exercise(abs)
		return
	}
	tmp, _ := os.MkdirTemp("", "go-fde-*")
	defer os.RemoveAll(tmp)
	exercise(tmp)
	_ = errors.New
	_ = io.EOF
}
