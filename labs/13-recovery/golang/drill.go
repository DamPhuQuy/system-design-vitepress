package recovery

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"system-design-labs/common/golang/sqlite"
)

type SeatState struct {
	Owner    string `json:"owner"`
	Revision int64  `json:"revision"`
	Status   string `json:"status"`
}

type Change struct {
	Key        string     `json:"key"`
	Before     *SeatState `json:"before"`
	BeforeHash string     `json:"before_hash"`
	After      *SeatState `json:"after"`
	AfterHash  string     `json:"after_hash"`
	Reason     string     `json:"reason"`
}

type Manifest struct {
	Changes          []Change `json:"changes"`
	ManifestHash     string   `json:"manifest_hash"`
	RepairID         string   `json:"repair_id"`
	Source           string   `json:"source"`
	SourceFileSha256 string   `json:"source_file_sha256,omitempty"`
}

func Canonical(v any) []byte {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return b
}

func Digest(v any) string {
	sum := sha256.Sum256(Canonical(v))
	return hex.EncodeToString(sum[:])
}

func RowState(db *sqlite.DB, key string) (*SeatState, error) {
	row, ok, err := db.QueryOne("SELECT owner, revision, status FROM seats WHERE seat_id=?", key)
	if err != nil || !ok {
		return nil, err
	}
	return &SeatState{Owner: row.Str(0), Revision: row.Int(1), Status: row.Str(2)}, nil
}

func Record(db *sqlite.DB, key string, state *SeatState) error {
	if state == nil {
		_, err := db.Exec("DELETE FROM seats WHERE seat_id=?", key)
		return err
	}
	_, err := db.Exec(
		`INSERT INTO seats(seat_id,owner,revision,status) VALUES(?,?,?,?)
		 ON CONFLICT(seat_id) DO UPDATE SET owner=excluded.owner,
		 revision=excluded.revision,status=excluded.status`,
		key, state.Owner, state.Revision, state.Status,
	)
	return err
}

func Setup(path string) error {
	db, err := sqlite.Open(path)
	if err != nil {
		return err
	}
	defer db.Close()
	if err := db.ExecScript(`
		PRAGMA foreign_keys=ON;
		CREATE TABLE seats(
		  seat_id TEXT PRIMARY KEY, owner TEXT NOT NULL,
		  revision INTEGER NOT NULL, status TEXT NOT NULL);
		CREATE TABLE business_events(
		  event_id TEXT PRIMARY KEY, seat_id TEXT NOT NULL, revision INTEGER NOT NULL,
		  owner TEXT NOT NULL, status TEXT NOT NULL, payload_hash TEXT NOT NULL);
		CREATE TABLE repair_journal(
		  repair_id TEXT PRIMARY KEY, manifest_hash TEXT NOT NULL,
		  committed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
		CREATE TABLE external_effects(
		  effect_id TEXT PRIMARY KEY, kind TEXT NOT NULL, state TEXT NOT NULL);
		CREATE TABLE effect_reconciliation(
		  repair_id TEXT NOT NULL, effect_id TEXT NOT NULL, disposition TEXT NOT NULL,
		  PRIMARY KEY(repair_id,effect_id));
	`); err != nil {
		return err
	}
	type ev struct {
		id, seat string
		rev      int64
		owner    string
		status   string
	}
	events := []ev{
		{"evt-001", "seat-1", 7, "Alice", "active"},
		{"evt-002", "seat-2", 4, "Bob", "active"},
		{"evt-003", "seat-3", 9, "Carol", "active"},
		{"evt-004", "seat-3", 11, "Dana", "active"},
		{"evt-005", "seat-3", 12, "Dana", "active"},
	}
	for _, e := range events {
		body := map[string]any{
			"event_id": e.id, "owner": e.owner, "revision": e.rev, "seat_id": e.seat, "status": e.status,
		}
		if _, err := db.Exec("INSERT INTO business_events VALUES(?,?,?,?,?,?)",
			e.id, e.seat, e.rev, e.owner, e.status, Digest(body)); err != nil {
			return err
		}
	}
	if err := Record(db, "seat-1", &SeatState{"Mallory", 7, "active"}); err != nil {
		return err
	}
	if err := Record(db, "seat-3", &SeatState{"Dana", 12, "active"}); err != nil {
		return err
	}
	_, err = db.Exec("INSERT INTO external_effects VALUES('receipt-1','email','sent')")
	return err
}

func ExpectedRows(db *sqlite.DB) (map[string]SeatState, error) {
	rows, err := db.Query("SELECT event_id,seat_id,revision,owner,status,payload_hash FROM business_events ORDER BY seat_id,revision,event_id")
	if err != nil {
		return nil, err
	}
	latest := map[string]SeatState{}
	for _, r := range rows {
		id, seat, rev, owner, status, phash := r.Str(0), r.Str(1), r.Int(2), r.Str(3), r.Str(4), r.Str(5)
		body := map[string]any{"event_id": id, "owner": owner, "revision": rev, "seat_id": seat, "status": status}
		if Digest(body) != phash {
			return nil, fmt.Errorf("event payload hash mismatch: %s", id)
		}
		cur := SeatState{Owner: owner, Revision: rev, Status: status}
		prior, ok := latest[seat]
		if ok && prior.Revision == rev && prior != cur {
			return nil, fmt.Errorf("conflicting business history at %s revision %d", seat, rev)
		}
		if !ok || rev > prior.Revision {
			latest[seat] = cur
		}
	}
	return latest, nil
}

func manifestBodyHash(m Manifest) string {
	body := map[string]any{
		"changes":   m.Changes,
		"repair_id": m.RepairID,
		"source":    m.Source,
	}
	if m.SourceFileSha256 != "" {
		body["source_file_sha256"] = m.SourceFileSha256
	}
	return Digest(body)
}

func RehashManifest(m *Manifest) {
	m.ManifestHash = manifestBodyHash(*m)
}

func BuildManifest(db *sqlite.DB, repairID string) (Manifest, error) {
	expected, err := ExpectedRows(db)
	if err != nil {
		return Manifest{}, err
	}
	seatRows, err := db.Query("SELECT seat_id FROM seats")
	if err != nil {
		return Manifest{}, err
	}
	keySet := map[string]bool{}
	for k := range expected {
		keySet[k] = true
	}
	for _, r := range seatRows {
		keySet[r.Str(0)] = true
	}
	keys := make([]string, 0, len(keySet))
	for k := range keySet {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var changes []Change
	for _, key := range keys {
		before, err := RowState(db, key)
		if err != nil {
			return Manifest{}, err
		}
		var after *SeatState
		if s, ok := expected[key]; ok {
			cp := s
			after = &cp
		}
		if before != nil && after == nil {
			return Manifest{}, fmt.Errorf("missing source for existing row %s; quarantine for review", key)
		}
		if before != nil && after != nil && *before == *after {
			continue
		}
		if before != nil && after != nil && before.Revision > after.Revision {
			return Manifest{}, fmt.Errorf("refusing stale source for newer target row %s", key)
		}
		changes = append(changes, Change{
			Key:        key,
			Before:     before,
			BeforeHash: Digest(before),
			After:      after,
			AfterHash:  Digest(after),
			Reason:     "replay of verified business event history",
		})
	}
	m := Manifest{
		RepairID: repairID,
		Source:   "business_events snapshot sha256",
		Changes:  changes,
	}
	RehashManifest(&m)
	return m, nil
}

func ValidateManifest(m Manifest) error {
	if manifestBodyHash(m) != m.ManifestHash {
		return errors.New("manifest hash mismatch")
	}
	for _, c := range m.Changes {
		if c.After == nil {
			return errors.New("deletion requires separate evidence and approval")
		}
		if Digest(c.Before) != c.BeforeHash {
			return errors.New("preimage hash mismatch")
		}
		if Digest(c.After) != c.AfterHash {
			return errors.New("postimage hash mismatch")
		}
	}
	return nil
}

func ApplyManifest(db *sqlite.DB, m Manifest, failBeforeCommit bool) (string, error) {
	if err := ValidateManifest(m); err != nil {
		return "", err
	}
	prior, ok, err := db.QueryOne("SELECT manifest_hash FROM repair_journal WHERE repair_id=?", m.RepairID)
	if err != nil {
		return "", err
	}
	if ok {
		if prior.Str(0) != m.ManifestHash {
			return "", errors.New("repair ID already used for another manifest")
		}
		return "already-committed", nil
	}
	if _, err := db.Exec("BEGIN IMMEDIATE"); err != nil {
		return "", err
	}
	committed := false
	defer func() {
		if !committed {
			_, _ = db.Exec("ROLLBACK")
		}
	}()
	for _, c := range m.Changes {
		cur, err := RowState(db, c.Key)
		if err != nil {
			return "", err
		}
		if Digest(cur) != c.BeforeHash {
			return "", fmt.Errorf("preimage changed since review: %s", c.Key)
		}
		if err := Record(db, c.Key, c.After); err != nil {
			return "", err
		}
	}
	if failBeforeCommit {
		return "", errors.New("simulated process failure before commit")
	}
	if _, err := db.Exec("INSERT INTO repair_journal(repair_id,manifest_hash) VALUES(?,?)", m.RepairID, m.ManifestHash); err != nil {
		return "", err
	}
	if _, err := db.Exec("COMMIT"); err != nil {
		return "", err
	}
	committed = true
	return "committed", nil
}

func writeJSON(path string, v any) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	if err := os.WriteFile(path, append(b, '\n'), 0o644); err != nil {
		return err
	}
	return os.Chmod(path, 0o444)
}

func require(cond bool, msg string) {
	if !cond {
		panic(msg)
	}
}

func RunDrill(out string) error {
	if entries, err := os.ReadDir(out); err == nil && len(entries) > 0 {
		return fmt.Errorf("output directory is not empty: %s", out)
	}
	if err := os.MkdirAll(out, 0o755); err != nil {
		return err
	}
	dbPath := filepath.Join(out, "recovery.sqlite")
	if err := Setup(dbPath); err != nil {
		return err
	}
	db, err := sqlite.Open(dbPath)
	if err != nil {
		return err
	}
	sourcePath := filepath.Join(out, "evidence.sqlite")
	_ = db.ExecScript("PRAGMA wal_checkpoint(FULL)")
	_ = db.Close()
	rawDB, err := os.ReadFile(dbPath)
	if err != nil {
		return err
	}
	if err := os.WriteFile(sourcePath, rawDB, 0o444); err != nil {
		return err
	}
	sum := sha256.Sum256(rawDB)
	sourceHash := hex.EncodeToString(sum[:])

	db, err = sqlite.Open(dbPath)
	if err != nil {
		return err
	}
	defer db.Close()

	getMap := func() map[string]*SeatState {
		m := map[string]*SeatState{}
		for _, k := range []string{"seat-1", "seat-2", "seat-3"} {
			s, _ := RowState(db, k)
			m[k] = s
		}
		return m
	}
	before := getMap()
	manifest, err := BuildManifest(db, "repair-2026-001")
	require(err == nil, "build manifest")
	manifest.SourceFileSha256 = sourceHash
	RehashManifest(&manifest)
	require(writeJSON(filepath.Join(out, "repair-manifest.json"), manifest) == nil, "write manifest")

	var tampered Manifest
	_ = json.Unmarshal(Canonical(manifest), &tampered)
	tampered.Changes[0].After.Owner = "Mallory"
	err = ValidateManifest(tampered)
	require(err != nil && strings.Contains(err.Error(), "hash mismatch"), "tampered rejected")

	drift := manifest.Changes[0].Key
	driftState, _ := RowState(db, drift)
	_ = Record(db, drift, &SeatState{"ConcurrentEdit", driftState.Revision, driftState.Status})
	_, err = ApplyManifest(db, manifest, false)
	require(err != nil && strings.Contains(err.Error(), "preimage changed"), "drift rejected")
	s2, _ := RowState(db, "seat-2")
	require((s2 == nil) == (before["seat-2"] == nil), "seat-2 unchanged")

	_ = Record(db, drift, driftState)
	manifest, err = BuildManifest(db, "repair-2026-002")
	require(err == nil, "build approved")
	manifest.SourceFileSha256 = sourceHash
	RehashManifest(&manifest)
	require(writeJSON(filepath.Join(out, "repair-manifest-approved.json"), manifest) == nil, "write approved")

	_, err = ApplyManifest(db, manifest, true)
	require(err != nil && strings.Contains(err.Error(), "simulated process failure"), "precommit fail")
	s1, _ := RowState(db, "seat-1")
	require(*s1 == *before["seat-1"], "seat-1 rolled back")
	outcome, err := ApplyManifest(db, manifest, false)
	require(err == nil && outcome == "committed", "committed")
	afterCommit := getMap()
	replay, err := ApplyManifest(db, manifest, false)
	require(err == nil && replay == "already-committed", "idempotent replay")

	ro, err := sqlite.OpenReadOnly("file:" + filepath.ToSlash(sourcePath))
	require(err == nil, "open ro")
	expected, err := ExpectedRows(ro)
	_ = ro.Close()
	require(err == nil, "expected rows")
	rows, err := db.Query("SELECT seat_id,owner,revision,status FROM seats")
	require(err == nil && len(rows) == len(expected), "actual count")
	for _, r := range rows {
		exp := expected[r.Str(0)]
		require(exp.Owner == r.Str(1) && exp.Revision == r.Int(2) && exp.Status == r.Str(3), "actual match")
	}
	require(*afterCommit["seat-3"] == *before["seat-3"], "seat-3 preserved")
	eff, _, _ := db.QueryOne("SELECT state FROM external_effects WHERE effect_id='receipt-1'")
	require(eff.Str(0) == "sent", "external effect untouched")
	rec, _, _ := db.QueryOne("SELECT COUNT(*) FROM effect_reconciliation")
	require(rec.Int(0) == 0, "no reconciliation")

	changedKeys := make([]string, 0, len(manifest.Changes))
	for _, c := range manifest.Changes {
		changedKeys = append(changedKeys, c.Key)
	}
	report := map[string]any{
		"repair_id":                manifest.RepairID,
		"source_evidence_sha256":   sourceHash,
		"manifest_sha256":          manifest.ManifestHash,
		"changed_keys":             changedKeys,
		"preserved_newer_key":      "seat-3",
		"before":                   before,
		"after":                    afterCommit,
		"external_effects_replayed": false,
	}
	require(writeJSON(filepath.Join(out, "repair-result.json"), report) == nil, "write result")
	fmt.Printf("PASS: selective repair, rollback, replay, and validation; evidence: %s\n", out)
	fmt.Printf("changed=%s; preserved=seat-3; external effects replayed=0\n", strings.Join(changedKeys, ","))
	return nil
}
