package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"sync/atomic"

	field "system-design-labs/29-field/golang"
	"system-design-labs/common/golang/sqlite"
)

func check(ok bool, msg string) {
	if !ok {
		panic(msg)
	}
}

func doReq(port int, tokens map[string]string, site string, body any, actor, route string) (int, any) {
	if actor == "" {
		actor = site
	}
	if route == "" {
		route = "slots"
	}
	var raw []byte
	method := http.MethodGet
	if body != nil {
		method = http.MethodPost
		switch b := body.(type) {
		case []byte:
			raw = b
		default:
			raw, _ = json.Marshal(b)
		}
	}
	req, _ := http.NewRequest(method, fmt.Sprintf("http://127.0.0.1:%d/%s/%s", port, site, route), bytes.NewReader(raw))
	req.Header.Set("Authorization", "Bearer "+tokens[actor])
	req.Header.Set("Content-Type", "application/json")
	if body != nil {
		req.ContentLength = int64(len(raw))
	}
	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		return 0, "unknown"
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	if route == "metrics" {
		return resp.StatusCode, string(data)
	}
	var parsed any
	_ = json.Unmarshal(data, &parsed)
	return resp.StatusCode, parsed
}

func backup(srcPath, dstPath string) {
	src, err := sqlite.Open(srcPath)
	check(err == nil, "open src")
	defer src.Close()
	dst, err := sqlite.Open(dstPath)
	check(err == nil, "open dst")
	defer dst.Close()
	check(src.BackupTo(dst) == nil, "backup failed")
	row, _, _ := dst.QueryOne("PRAGMA integrity_check")
	check(row.Str(0) == "ok", "backup integrity")
}

func obsCount(dbPath string) int {
	db, _ := sqlite.Open(dbPath)
	defer db.Close()
	row, _, _ := db.QueryOne("SELECT COUNT(*) FROM observation")
	return int(row.Int(0))
}

func transportTrial(root string) map[string]any {
	dbPath := filepath.Join(root, "transport.db")
	queuePath := filepath.Join(root, "edge.db")
	check(field.CreateDB(dbPath, 0) == nil, "create db")
	var now atomic.Int64
	now.Store(5)
	tokens := field.Credentials()
	item := map[string]any{"slot": 0, "revision": "v1", "flag": 1}

	edge, _ := sqlite.Open(queuePath)
	_ = edge.ExecScript("CREATE TABLE pending(slot INTEGER PRIMARY KEY,payload TEXT)")
	itemBytes, _ := json.Marshal(item)
	_, _ = edge.Exec("INSERT INTO pending VALUES(0,?)", string(itemBytes))
	_ = edge.Close()

	srv1, port1, err := field.StartServer(dbPath, tokens, now.Load, func(string, int64) bool { return true }, 0)
	check(err == nil, "start srv1")
	st, _ := doReq(port1, tokens, "A", item, "", "")
	check(st == 0, "expected ambiguous commit")
	_ = srv1.Shutdown(context.Background())

	now.Store(250)
	srv2, port2, err := field.StartServer(dbPath, tokens, now.Load, nil, 0)
	check(err == nil, "start srv2")
	edge2, _ := sqlite.Open(queuePath)
	row, _, _ := edge2.QueryOne("SELECT payload FROM pending")
	var saved map[string]any
	_ = json.Unmarshal([]byte(row.Str(0)), &saved)
	st2, body2 := doReq(port2, tokens, "A", saved, "", "")
	check(st2 == 200 && body2 == "duplicate", "retry")
	_, _ = edge2.Exec("DELETE FROM pending WHERE slot=0")
	_ = edge2.Close()

	_, aSlots := doReq(port2, tokens, "A", nil, "", "")
	check(aSlots.([]any)[0].(map[string]any)["state"] == "timely", "timely after retry")
	stT1, _ := doReq(port2, tokens, "B", nil, "A", "")
	check(stT1 == 403, "tenant read")
	stT2, _ := doReq(port2, tokens, "B", item, "A", "")
	check(stT2 == 403, "tenant write")
	stT3, _ := doReq(port2, tokens, "B", nil, "A", "metrics")
	check(stT3 == 403, "tenant metrics")
	stDup, _ := doReq(port2, tokens, "A", []byte(`{"flag":0,"flag":1,"revision":"v1","slot":1}`), "", "")
	check(stDup == 400, "ambiguous JSON")
	stFut, _ := doReq(port2, tokens, "A", map[string]any{"slot": 3, "revision": "v1", "flag": 1}, "", "")
	check(stFut == 422, "future slot")
	stB, _ := doReq(port2, tokens, "B", map[string]any{"slot": 0, "revision": "v1", "flag": 0}, "", "")
	check(stB == 201, "independent site")
	_, bSlots := doReq(port2, tokens, "B", nil, "", "")
	check(bSlots.([]any)[0].(map[string]any)["suggestion"] == nil, "late suggestion")

	var startWg, doneWg sync.WaitGroup
	startWg.Add(1)
	doneWg.Add(2)
	race := make([]int, 2)
	for idx, fl := range []int{0, 1} {
		go func(i, flagVal int) {
			defer doneWg.Done()
			startWg.Wait()
			code, _ := doReq(port2, tokens, "A", map[string]any{"slot": 1, "revision": "v1", "flag": flagVal}, "", "")
			race[i] = code
		}(idx, fl)
	}
	startWg.Done()
	doneWg.Wait()
	sort.Ints(race)
	check(race[0] == 201 && race[1] == 409, "conflicting writers")

	_, original := doReq(port2, tokens, "A", nil, "", "")
	origArr := original.([]any)
	check(origArr[1].(map[string]any)["state"] == "late" && origArr[2].(map[string]any)["state"] == "pending", "state boundaries")
	restored := filepath.Join(root, "restored.db")
	backup(dbPath, restored)
	stPost, _ := doReq(port2, tokens, "A", map[string]any{"slot": 2, "revision": "v1", "flag": 1}, "", "")
	check(stPost == 201, "post-backup write")
	_ = srv2.Shutdown(context.Background())

	check(obsCount(dbPath) == 4, "source count")
	check(obsCount(restored) == 3, "restore count")

	srv3, port3, _ := field.StartServer(restored, tokens, now.Load, nil, 0)
	_, restView := doReq(port3, tokens, "A", nil, "", "")
	_ = srv3.Shutdown(context.Background())
	bOrig, _ := json.Marshal(original)
	bRest, _ := json.Marshal(restView)
	check(bytes.Equal(bOrig, bRest), "restored read path")
	check(restView.([]any)[2].(map[string]any)["state"] == "pending", "missing later write")

	return map[string]any{
		"lost_reply":    "retried after reopen",
		"race":          race,
		"source_rows":   4,
		"restored_rows": 3,
		"release":       "hold until post-backup write reconciled",
	}
}

func pilot(root, mode string) map[string]any {
	dbPath := filepath.Join(root, mode+".db")
	check(field.CreateDB(dbPath, 0) == nil, "create db")
	tokens := field.Credentials()
	var now atomic.Int64
	type ev struct {
		visible int64
		site    string
		slot    int
		flag    int
		rev     string
	}
	var events []ev
	for _, site := range []string{"A", "B"} {
		for i := 0; i < 100; i++ {
			shifted := site == "B" && mode == "drift"
			flag := 0
			if shifted && i%10 == 1 || !shifted && i%10 == 0 {
				flag = 1
			}
			due := int64(i * 120)
			visible := due + 10
			if mode == "link" && site == "B" {
				if i >= 30 && i < 35 {
					continue
				}
				if i >= 10 && i < 30 {
					visible = 3610
				}
			}
			rev := "v1"
			if shifted {
				rev = "v2"
			}
			events = append(events, ev{visible, site, i, flag, rev})
		}
	}
	sort.Slice(events, func(i, j int) bool {
		if events[i].visible != events[j].visible {
			return events[i].visible < events[j].visible
		}
		if events[i].site != events[j].site {
			return events[i].site < events[j].site
		}
		return events[i].slot < events[j].slot
	})

	srv, port, _ := field.StartServer(dbPath, tokens, now.Load, nil, 0)
	defer srv.Shutdown(context.Background())

	for _, e := range events {
		now.Store(e.visible)
		body := map[string]any{"slot": e.slot, "flag": e.flag, "revision": e.rev}
		code, _ := doReq(port, tokens, e.site, body, "", "")
		check(code == 201, "first delivery")
		if e.slot%5 == 0 {
			code2, _ := doReq(port, tokens, e.site, body, "", "")
			check(code2 == 200, "duplicate delivery")
		}
	}
	now.Store(12100)
	report := map[string]any{}
	for _, site := range []string{"A", "B"} {
		st, rawRows := doReq(port, tokens, site, nil, "", "")
		rows := rawRows.([]any)
		check(st == 200 && len(rows) == 100, "roster")
		timely, late, missing, flags, trueFlags := 0, 0, 0, 0, 0
		for _, rr := range rows {
			r := rr.(map[string]any)
			switch r["state"] {
			case "timely":
				timely++
			case "late":
				late++
			case "missing":
				missing++
			}
			if sug, ok := r["suggestion"].(float64); ok && sug == 1 {
				flags++
				if int(r["slot"].(float64))%10 == 0 {
					trueFlags++
				}
			}
		}
		mst, mtxt := doReq(port, tokens, site, nil, "", "metrics")
		check(mst == 200, "scrape")
		mStr := mtxt.(string)
		for _, pair := range []struct {
			st string
			n  int
		}{{"timely", timely}, {"late", late}, {"missing", missing}} {
			check(strings.Contains(mStr, fmt.Sprintf(`field_slots{site="%s",state="%s"} %d`, site, pair.st, pair.n)), "metric mismatch")
		}
		hold := timely < 95 || trueFlags < 9
		dec := "continue shadow only"
		if hold {
			dec = "manual fallback"
			c, _ := sqlite.Open(dbPath)
			_, _ = c.Exec("UPDATE policy SET enabled=0 WHERE site=?", site)
			_ = c.Close()
			_, after := doReq(port, tokens, site, nil, "", "")
			for _, rr := range after.([]any) {
				check(rr.(map[string]any)["suggestion"] == nil, "containment")
			}
		}
		report[site] = map[string]any{
			"timely": timely, "late": late, "missing": missing,
			"flags": flags, "correct_flags": trueFlags, "issues": 10, "decision": dec,
		}
	}
	_, aAfter := doReq(port, tokens, "A", nil, "", "")
	check(aAfter.([]any)[0].(map[string]any)["suggestion"].(float64) == 1, "unaffected site")
	b := report["B"].(map[string]any)
	exp := map[string][4]int{
		"normal": {100, 0, 0, 10},
		"link":   {75, 20, 5, 7},
		"drift":  {100, 0, 0, 0},
	}[mode]
	check([4]int{b["timely"].(int), b["late"].(int), b["missing"].(int), b["correct_flags"].(int)} == exp, "pilot outcome")
	return report
}

func main() {
	tmp, err := os.MkdirTemp("", "go-field-*")
	check(err == nil, "mkdtemp")
	defer os.RemoveAll(tmp)
	evidence := map[string]any{
		"scope":     "Synthetic clocks and labels. Real loopback HTTP and local SQLite.",
		"transport": transportTrial(tmp),
		"normal":    pilot(tmp, "normal"),
		"link":      pilot(tmp, "link"),
		"drift":     pilot(tmp, "drift"),
	}
	b, _ := json.MarshalIndent(evidence, "", "  ")
	fmt.Println(string(b))
}
