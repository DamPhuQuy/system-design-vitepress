package field

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"

	"system-design-labs/common/golang/sqlite"
)

func CreateDB(path string, start int64) error {
	db, err := sqlite.Open(path)
	if err != nil {
		return err
	}
	defer db.Close()
	if err := db.ExecScript(`
		CREATE TABLE schedule(site TEXT, slot INTEGER, due INTEGER, PRIMARY KEY(site,slot));
		CREATE TABLE observation(site TEXT, slot INTEGER, flag INTEGER NOT NULL,
		    revision TEXT NOT NULL, visible INTEGER NOT NULL,
		    PRIMARY KEY(site,slot), FOREIGN KEY(site,slot) REFERENCES schedule);
		CREATE TABLE policy(site TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
	`); err != nil {
		return err
	}
	_, _ = db.Exec("BEGIN")
	for _, s := range []string{"A", "B"} {
		for i := int64(0); i < 100; i++ {
			_, _ = db.Exec("INSERT INTO schedule VALUES(?,?,?)", s, i, start+i*120)
		}
	}
	_, _ = db.Exec("INSERT INTO policy VALUES('A',1),('B',1)")
	_, _ = db.Exec("COMMIT")
	return nil
}

func ParseUniqueJSON(raw []byte) (map[string]any, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	tok, err := dec.Token()
	if err != nil {
		return nil, err
	}
	d, ok := tok.(json.Delim)
	if !ok || d != '{' {
		return nil, errors.New("expected JSON object")
	}
	out := map[string]any{}
	for dec.More() {
		kt, err := dec.Token()
		if err != nil {
			return nil, err
		}
		k, ok := kt.(string)
		if !ok {
			return nil, errors.New("expected string key")
		}
		if _, exists := out[k]; exists {
			return nil, errors.New("duplicate JSON field")
		}
		var v any
		if err := dec.Decode(&v); err != nil {
			return nil, err
		}
		out[k] = v
	}
	if _, err := dec.Token(); err != nil {
		return nil, err
	}
	if _, err := dec.Token(); err != io.EOF {
		return nil, errors.New("trailing JSON")
	}
	return out, nil
}

func accept(dbPath, site string, payload map[string]any, clock func() int64) (int, string) {
	if len(payload) != 3 {
		return 400, "schema"
	}
	rawSlot, ok1 := payload["slot"].(json.Number)
	rawFlag, ok2 := payload["flag"].(json.Number)
	rev, ok3 := payload["revision"].(string)
	if !ok1 || !ok2 || !ok3 {
		return 400, "schema"
	}
	slot, err1 := rawSlot.Int64()
	flag, err2 := rawFlag.Int64()
	if err1 != nil || err2 != nil || slot < 0 || slot >= 100 || (flag != 0 && flag != 1) || (rev != "v1" && rev != "v2") {
		return 400, "schema"
	}
	db, err := sqlite.Open(dbPath)
	if err != nil {
		return 503, "storage unavailable"
	}
	defer db.Close()
	db.SetBusyTimeout(3000)
	_ = db.ExecScript("PRAGMA foreign_keys=ON")
	if _, err := db.Exec("BEGIN IMMEDIATE"); err != nil {
		return 503, "storage unavailable"
	}
	committed := false
	defer func() {
		if !committed {
			_, _ = db.Exec("ROLLBACK")
		}
	}()
	due, hasDue, err := db.QueryOne("SELECT due FROM schedule WHERE site=? AND slot=?", site, slot)
	if err != nil {
		return 503, "storage unavailable"
	}
	now := clock()
	if !hasDue || due.Int(0) > now {
		return 422, "outside schedule"
	}
	prev, hasPrev, err := db.QueryOne("SELECT flag,revision FROM observation WHERE site=? AND slot=?", site, slot)
	if err != nil {
		return 503, "storage unavailable"
	}
	if hasPrev {
		_, _ = db.Exec("COMMIT")
		committed = true
		if prev.Int(0) == flag && prev.Str(1) == rev {
			return 200, "duplicate"
		}
		return 409, "conflict"
	}
	if _, err := db.Exec("INSERT INTO observation VALUES(?,?,?,?,?)", site, slot, flag, rev, now); err != nil {
		return 503, "storage unavailable"
	}
	if _, err := db.Exec("COMMIT"); err != nil {
		return 503, "storage unavailable"
	}
	committed = true
	return 201, "recorded"
}

type SlotView struct {
	Slot       int64  `json:"slot"`
	Due        int64  `json:"due"`
	State      string `json:"state"`
	Suggestion *int64 `json:"suggestion"`
}

func View(dbPath, site string, now int64) ([]SlotView, error) {
	db, err := sqlite.Open(dbPath)
	if err != nil {
		return nil, err
	}
	defer db.Close()
	rows, err := db.Query(`
		SELECT s.slot,s.due,o.visible,o.flag,p.enabled FROM schedule s
		JOIN policy p ON p.site=s.site
		LEFT JOIN observation o ON o.site=s.site AND o.slot=s.slot
		WHERE s.site=? AND s.due<=? ORDER BY s.slot`, site, now)
	if err != nil {
		return nil, err
	}
	out := make([]SlotView, 0, len(rows))
	for _, r := range rows {
		slot, due, enabled := r.Int(0), r.Int(1), r.Int(4)
		var state string
		if r.IsNull(2) {
			if now <= due+60 {
				state = "pending"
			} else {
				state = "missing"
			}
		} else if r.Int(2) > due+60 {
			state = "late"
		} else {
			state = "timely"
		}
		var sug *int64
		if state == "timely" && enabled != 0 && !r.IsNull(3) {
			v := r.Int(3)
			sug = &v
		}
		out = append(out, SlotView{Slot: slot, Due: due, State: state, Suggestion: sug})
	}
	return out, nil
}

func Metrics(dbPath, site string, now int64) (string, error) {
	rows, err := View(dbPath, site, now)
	if err != nil {
		return "", err
	}
	lines := []string{
		"# HELP field_slots Scheduled slots past their deadline by receipt state.",
		"# TYPE field_slots gauge",
	}
	for _, st := range []string{"timely", "late", "missing"} {
		cnt := 0
		for _, r := range rows {
			if r.Due+60 < now && r.State == st {
				cnt++
			}
		}
		lines = append(lines, fmt.Sprintf(`field_slots{site="%s",state="%s"} %d`, site, st, cnt))
	}
	return strings.Join(lines, "\n") + "\n", nil
}

func Credentials() map[string]string {
	out := map[string]string{}
	for _, site := range []string{"A", "B"} {
		buf := make([]byte, 24)
		_, _ = rand.Read(buf)
		out[site] = hex.EncodeToString(buf)
	}
	return out
}

func StartServer(dbPath string, tokens map[string]string, clock func() int64, drop func(string, int64) bool, port int) (*http.Server, int, error) {
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		return nil, 0, err
	}
	srv := &http.Server{
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			reply := func(status int, body any, isText bool) {
				var raw []byte
				if isText {
					w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
					raw = []byte(body.(string))
				} else {
					w.Header().Set("Content-Type", "application/json")
					raw, _ = json.Marshal(body)
				}
				w.Header().Set("Cache-Control", "no-store")
				w.Header().Set("Content-Length", strconv.Itoa(len(raw)))
				w.WriteHeader(status)
				_, _ = w.Write(raw)
			}
			parts := strings.Split(r.URL.Path, "/")
			if len(parts) != 3 {
				reply(404, "route", false)
				return
			}
			site, route := parts[1], parts[2]
			tok, ok := tokens[site]
			if !ok {
				reply(404, "route", false)
				return
			}
			auth := r.Header.Values("Authorization")
			if len(auth) != 1 || !hmac.Equal([]byte(auth[0]), []byte("Bearer "+tok)) {
				reply(403, "denied", false)
				return
			}
			if r.Method == http.MethodGet && route == "slots" {
				v, err := View(dbPath, site, clock())
				if err != nil {
					reply(503, "storage unavailable", false)
					return
				}
				reply(200, v, false)
				return
			}
			if r.Method == http.MethodGet && route == "metrics" {
				m, err := Metrics(dbPath, site, clock())
				if err != nil {
					reply(503, "storage unavailable", false)
					return
				}
				reply(200, m, true)
				return
			}
			if r.Method != http.MethodPost || route != "slots" {
				reply(404, "route", false)
				return
			}
			if r.ContentLength < 1 || r.ContentLength > 1024 {
				if r.ContentLength > 1024 {
					reply(413, "size", false)
				} else {
					reply(400, "framing", false)
				}
				return
			}
			ct := strings.ToLower(strings.TrimSpace(strings.Split(r.Header.Get("Content-Type"), ";")[0]))
			if ct != "application/json" {
				reply(415, "type", false)
				return
			}
			raw, err := io.ReadAll(io.LimitReader(r.Body, 1025))
			if err != nil || int64(len(raw)) != r.ContentLength {
				reply(400, "incomplete", false)
				return
			}
			obj, err := ParseUniqueJSON(raw)
			if err != nil {
				reply(400, "invalid input", false)
				return
			}
			status, msg := accept(dbPath, site, obj, clock)
			if status == 201 && drop != nil {
				slotNum, _ := obj["slot"].(json.Number).Int64()
				if drop(site, slotNum) {
					if hj, ok := w.(http.Hijacker); ok {
						conn, _, err := hj.Hijack()
						if err == nil {
							_ = conn.Close()
							return
						}
					}
				}
			}
			reply(status, msg, false)
		}),
	}
	go func() { _ = srv.Serve(ln) }()
	actualPort := ln.Addr().(*net.TCPAddr).Port
	return srv, actualPort, nil
}
