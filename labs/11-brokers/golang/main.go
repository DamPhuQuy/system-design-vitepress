package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"system-design-labs/common/golang/sqlite"
)

type ledger struct {
	path string
}

type eventMsg struct {
	Event  string `json:"event"`
	Amount int64  `json:"amount"`
}

func newLedger(path string) (*ledger, error) {
	db, err := sqlite.Open(path)
	if err != nil {
		return nil, err
	}
	defer db.Close()
	err = db.ExecScript(`
		CREATE TABLE inbox(event TEXT PRIMARY KEY, amount INTEGER NOT NULL);
		CREATE TABLE credit(event TEXT, amount INTEGER NOT NULL);
	`)
	if err != nil {
		return nil, err
	}
	return &ledger{path: path}, nil
}

func (l *ledger) apply(payload []byte) (int64, error) {
	var e eventMsg
	if err := json.Unmarshal(payload, &e); err != nil {
		return 0, err
	}
	db, err := sqlite.Open(l.path)
	if err != nil {
		return 0, err
	}
	defer db.Close()
	if _, err := db.Exec("BEGIN IMMEDIATE"); err != nil {
		return 0, err
	}
	committed := false
	defer func() {
		if !committed {
			_, _ = db.Exec("ROLLBACK")
		}
	}()
	inserted, err := db.Exec("INSERT INTO inbox VALUES(?,?) ON CONFLICT(event) DO NOTHING", e.Event, e.Amount)
	if err != nil {
		return 0, err
	}
	if inserted > 0 {
		if _, err := db.Exec("INSERT INTO credit VALUES(?,?)", e.Event, e.Amount); err != nil {
			return 0, err
		}
	} else {
		row, ok, err := db.QueryOne("SELECT amount FROM inbox WHERE event=?", e.Event)
		if err != nil {
			return 0, err
		}
		if !ok || row.Int(0) != e.Amount {
			return 0, errors.New("conflicting payload")
		}
	}
	if _, err := db.Exec("COMMIT"); err != nil {
		return 0, err
	}
	committed = true
	if inserted > 0 {
		fmt.Println("committed", e.Event)
	} else {
		fmt.Println("replay suppressed", e.Event)
	}
	return inserted, nil
}

func (l *ledger) rows() ([][2]any, error) {
	db, err := sqlite.Open(l.path)
	if err != nil {
		return nil, err
	}
	defer db.Close()
	rows, err := db.Query("SELECT event, amount FROM credit ORDER BY event")
	if err != nil {
		return nil, err
	}
	out := make([][2]any, 0, len(rows))
	for _, r := range rows {
		out = append(out, [2]any{r.Str(0), r.Int(1)})
	}
	return out, nil
}

func eventBytes(key string, amount int64) []byte {
	b, _ := json.Marshal(eventMsg{Event: key, Amount: amount})
	return b
}

func require(ok bool, why string) {
	if !ok {
		panic(why)
	}
}

func main() {
	mode := "ledger"
	var outDir string
	args := os.Args[1:]
	if len(args) > 0 {
		mode = args[0]
	}
	for i := 1; i < len(args); i++ {
		if args[i] == "--out" && i+1 < len(args) {
			outDir = args[i+1]
			i++
		}
	}
	if mode != "ledger" {
		fmt.Fprintf(os.Stderr, "Mode %q requires external broker libraries; use python/replay.py for rabbit/kafka.\n", mode)
		os.Exit(2)
	}
	folder := outDir
	if folder == "" {
		tmp, err := os.MkdirTemp("", "go-replay-*")
		if err != nil {
			panic(err)
		}
		defer os.RemoveAll(tmp)
		folder = tmp
	} else if err := os.MkdirAll(folder, 0o700); err != nil {
		panic(err)
	}
	db, err := newLedger(filepath.Join(folder, "ledger.db"))
	if err != nil {
		panic(err)
	}
	n1, err := db.apply(eventBytes("one", 5))
	require(err == nil && n1 == 1, "first")
	n2, err := db.apply(eventBytes("one", 5))
	require(err == nil && n2 == 0, "retry")
	_, err = db.apply(eventBytes("one", 9))
	require(err != nil && err.Error() == "conflicting payload", "unexpected rejection")
	rows, err := db.rows()
	require(err == nil && len(rows) == 1 && rows[0][0] == "one" && rows[0][1] == int64(5), "wrong effects")
	fmt.Println("Local ledger only. No broker contacted.")
}
