package recovery

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"system-design-labs/common/golang/sqlite"
)

func TestCLIDrillReallyCommits(t *testing.T) {
	tmp := t.TempDir()
	target := filepath.Join(tmp, "out")
	cmd := exec.Command("go", "run", "./cmd/repair_drill", "--out", target)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("cli failed: %v\n%s", err, string(out))
	}
	db, err := sqlite.Open(filepath.Join(target, "recovery.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	row, _, _ := db.QueryOne("SELECT count(*) FROM repair_journal")
	if row.Int(0) != 1 {
		t.Fatalf("expected 1 journal row, got %d", row.Int(0))
	}
	s1, _ := RowState(db, "seat-1")
	s2, _ := RowState(db, "seat-2")
	if s1.Owner != "Alice" || s2.Owner != "Bob" {
		t.Fatalf("unexpected owners: %+v %+v", s1, s2)
	}
}

func TestMissingSourceIsNotADelete(t *testing.T) {
	p := filepath.Join(t.TempDir(), "test.sqlite")
	if err := Setup(p); err != nil {
		t.Fatal(err)
	}
	db, _ := sqlite.Open(p)
	defer db.Close()
	_, _ = db.Exec("DELETE FROM business_events WHERE seat_id='seat-3'")
	_, err := BuildManifest(db, "partial")
	if err == nil || !strings.Contains(err.Error(), "missing source") {
		t.Fatalf("expected missing source error, got %v", err)
	}
	s3, _ := RowState(db, "seat-3")
	if s3.Owner != "Dana" {
		t.Fatalf("seat-3 changed: %+v", s3)
	}
}

func TestRehashedDeleteRequiresAuthority(t *testing.T) {
	p := filepath.Join(t.TempDir(), "test.sqlite")
	_ = Setup(p)
	db, _ := sqlite.Open(p)
	defer db.Close()
	m, _ := BuildManifest(db, "edit")
	m.Changes[0].After = nil
	m.Changes[0].AfterHash = Digest(nil)
	RehashManifest(&m)
	err := ValidateManifest(m)
	if err == nil || !strings.Contains(err.Error(), "deletion") {
		t.Fatalf("expected deletion error, got %v", err)
	}
}

func TestSharedFalseHistoryCanPass(t *testing.T) {
	p := filepath.Join(t.TempDir(), "test.sqlite")
	_ = Setup(p)
	db, _ := sqlite.Open(p)
	defer db.Close()
	wrong := map[string]any{
		"event_id": "evt-001", "owner": "Mallory", "revision": int64(7), "seat_id": "seat-1", "status": "active",
	}
	_, _ = db.Exec("UPDATE business_events SET owner=?, payload_hash=? WHERE event_id=?", "Mallory", Digest(wrong), "evt-001")
	m, err := BuildManifest(db, "shared-error")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ApplyManifest(db, m, false); err != nil {
		t.Fatal(err)
	}
	exp, _ := ExpectedRows(db)
	for k, v := range exp {
		got, _ := RowState(db, k)
		if *got != v {
			t.Fatalf("mismatch for %s: %+v != %+v", k, got, v)
		}
	}
	s1, _ := RowState(db, "seat-1")
	if s1.Revision == 7 && s1.Owner == "Alice" {
		t.Fatal("expected Mallory to stick")
	}
}

func TestChangedSecondKeyRollsBackFirstWrite(t *testing.T) {
	p := filepath.Join(t.TempDir(), "test.sqlite")
	_ = Setup(p)
	db, _ := sqlite.Open(p)
	defer db.Close()
	m, _ := BuildManifest(db, "drift")
	before, _ := RowState(db, "seat-1")
	_, _ = db.Exec("INSERT INTO seats VALUES ('seat-2','NewOwner',5,'active')")
	_, err := ApplyManifest(db, m, false)
	if err == nil || !strings.Contains(err.Error(), "preimage changed") {
		t.Fatalf("expected preimage changed, got %v", err)
	}
	after, _ := RowState(db, "seat-1")
	s2, _ := RowState(db, "seat-2")
	row, _, _ := db.QueryOne("SELECT count(*) FROM repair_journal")
	if *after != *before || s2.Owner != "NewOwner" || row.Int(0) != 0 {
		t.Fatalf("unexpected rollback state")
	}
	_ = os.RemoveAll(p)
}
