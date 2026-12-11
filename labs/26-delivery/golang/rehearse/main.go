package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

const limit = 16 * 1024

func check(ok bool, msg string) {
	if !ok {
		panic(msg)
	}
}

func runCmd(reject string, name string, args ...string) string {
	cmd := exec.Command(name, args...)
	var outBuf, errBuf strings.Builder
	cmd.Stdout = &outBuf
	cmd.Stderr = &errBuf
	err := cmd.Run()
	if reject == "" {
		check(err == nil, fmt.Sprintf("%s %v failed: %s", name, args, errBuf.String()))
	} else {
		check(err != nil && strings.Contains(errBuf.String(), reject),
			fmt.Sprintf("expected rejection %q, got err=%v stderr=%q", reject, err, errBuf.String()))
		fmt.Println("Observed expected rejection:", reject)
	}
	return strings.TrimSpace(outBuf.String())
}

func main() {
	if len(os.Args) < 2 {
		panic("usage: rehearse <test|stage|promote> [path]")
	}
	command := os.Args[1]
	var fileArg string
	if len(os.Args) >= 3 {
		fileArg, _ = filepath.Abs(os.Args[2])
	}
	here, _ := os.Getwd()
	sharedDir, _ := filepath.Abs(filepath.Join(here, "26-delivery"))
	if _, err := os.Stat(filepath.Join(sharedDir, "ci.sh")); err != nil {
		sharedDir, _ = filepath.Abs(filepath.Join(here, ".."))
	}

	tmp, err := os.MkdirTemp("", "go-delivery-*")
	check(err == nil, "mkdtemp")
	defer os.RemoveAll(tmp)

	releaseBin := filepath.Join(tmp, "release_bin")
	releaseSrc := filepath.Join(sharedDir, "golang", "release")
	runCmd("", "go", "build", "-o", releaseBin, releaseSrc)

	check(os.Chdir(tmp) == nil, "chdir")
	defer os.Chdir(here)

	ciBytes, _ := os.ReadFile(filepath.Join(sharedDir, "ci.sh"))
	check(os.WriteFile("ci.sh", ciBytes, 0o755) == nil, "copy ci.sh")
	runCmd("", "bash", filepath.Join(sharedDir, "setup.sh"))

	switchPtr := func(target, prior, cand, reject string) string {
		return runCmd(reject, releaseBin, "promote", target, prior, cand)
	}
	probe := func(target string) string {
		return runCmd("", releaseBin, "probe", target)
	}
	current := func(target string) string {
		b, _ := os.ReadFile(filepath.Join(target, "current"))
		return strings.TrimSpace(string(b))
	}
	verifyPtr := func(target, wanted string) {
		check(current(target) == wanted, target+" changed unexpectedly")
	}
	build := func(src string) string {
		check(os.WriteFile(filepath.Join("src", "__main__.py"), []byte(src), 0o644) == nil, "write main")
		return runCmd("", "bash", "ci.sh")
	}
	pkgPath := func(digest string) string { return filepath.Join("store", digest+".pyz") }
	revEnv := os.Getenv("GITHUB_SHA")
	if revEnv == "" {
		revEnv = "local"
	}
	ingest := func(rec map[string]string) (string, error) {
		if rec["revision"] != revEnv {
			return "", fmt.Errorf("wrong source revision")
		}
		blob, err := base64.StdEncoding.DecodeString(rec["payload"])
		if err != nil || len(blob) > limit {
			return "", fmt.Errorf("invalid payload")
		}
		sum := sha256.Sum256(blob)
		dg := hex.EncodeToString(sum[:])
		if dg != rec["sha256"] {
			return "", fmt.Errorf("transfer digest mismatch")
		}
		check(os.WriteFile(pkgPath(dg), blob, 0o644) == nil, "write pkg")
		return dg, nil
	}
	release := func(cand string, expectRollback bool) {
		old := current("live")
		switchPtr("live", old, cand, "")
		cmd := exec.Command(releaseBin, "probe", "live")
		out, err := cmd.CombinedOutput()
		if err != nil {
			switchPtr("live", cand, old, "")
			verifyPtr("live", old)
			fmt.Println("Restored:", probe("live"))
			check(expectRollback && strings.Contains(string(out), "wrong report"), string(out))
			fmt.Println("Detected wrong report and verified reversal.")
			return
		}
		fmt.Println(strings.TrimSpace(string(out)))
		check(!expectRollback, "a faulty candidate unexpectedly passed")
		verifyPtr("live", cand)
	}

	srcRaw, _ := os.ReadFile(filepath.Join("src", "__main__.py"))
	source := string(srcRaw)
	old := build(source)
	switchPtr("live", "empty", old, "")
	fmt.Println("Baseline:", probe("live"))

	if command == "promote" {
		raw, _ := os.ReadFile(fileArg)
		var rec map[string]string
		_ = json.Unmarshal(raw, &rec)
		cand, err := ingest(rec)
		check(err == nil, fmt.Sprint(err))
		release(cand, false)
		return
	}

	switchPtr("staging", "empty", old, "")
	bad := build(strings.ReplaceAll(source, "sum(values)", "sum(max(0, n) for n in values)"))
	switchPtr("staging", old, bad, "")
	fmt.Println("Weak staging check:", probe("staging"))
	release(bad, true)
	switchPtr("live", bad, old, "stale approval")
	verifyPtr("live", old)
	f, _ := os.OpenFile(pkgPath(bad), os.O_APPEND|os.O_WRONLY, 0o644)
	_, _ = f.WriteString("x")
	_ = f.Close()
	switchPtr("live", old, bad, "artifact mismatch")
	verifyPtr("live", old)

	ciTxt, _ := os.ReadFile("ci.sh")
	_ = os.WriteFile("ci.sh", []byte(strings.ReplaceAll(string(ciTxt), "digest=$(sha256sum",
		"check '60\\n44\\n-4\\n' 100\ndigest=$(sha256sum")), 0o755)
	runCmd("expected 100, got 104", "bash", "ci.sh")

	fixed := build(source + "\n# Signed cancellations are part of the report contract.\n")
	switchPtr("staging", bad, fixed, "")
	fmt.Println("Corrected staging:", probe("staging"))
	blob, _ := os.ReadFile(pkgPath(fixed))
	rec := map[string]string{
		"revision": revEnv,
		"sha256":   fixed,
		"payload":  base64.StdEncoding.EncodeToString(blob),
	}
	if command == "stage" {
		b, _ := json.Marshal(rec)
		_ = os.WriteFile(fileArg, b, 0o644)
		return
	}
	for _, tc := range []struct{ field, val, reason string }{
		{"sha256", strings.Repeat("0", 64), "transfer digest mismatch"},
		{"revision", "unexpected", "wrong source revision"},
	} {
		badRec := map[string]string{"revision": rec["revision"], "sha256": rec["sha256"], "payload": rec["payload"]}
		badRec[tc.field] = tc.val
		_, err := ingest(badRec)
		check(err != nil && err.Error() == tc.reason, fmt.Sprint(err))
		verifyPtr("live", old)
	}
	cand, err := ingest(rec)
	check(err == nil, fmt.Sprint(err))
	release(cand, false)
	fmt.Println("Release checks passed.")
}
