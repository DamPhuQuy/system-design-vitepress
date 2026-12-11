package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
)

var hex64 = regexp.MustCompile(`^[0-9a-f]{64}$`)

func fail(msg string) {
	fmt.Fprintln(os.Stderr, msg)
	os.Exit(1)
}

func require(ok bool, msg string) {
	if !ok {
		fail(msg)
	}
}

func artifact(digest string) string {
	require(hex64.MatchString(digest), "invalid digest")
	p := filepath.Join("store", digest+".pyz")
	raw, err := os.ReadFile(p)
	require(err == nil, "artifact mismatch")
	sum := sha256.Sum256(raw)
	require(hex.EncodeToString(sum[:]) == digest, "artifact mismatch")
	return p
}

func main() {
	require(len(os.Args) >= 3, "use promote or probe")
	op, env := os.Args[1], os.Args[2]
	args := os.Args[3:]
	require(env == "staging" || env == "live", "unknown target")

	lockFile, err := os.OpenFile(filepath.Join(env, "lock"), os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		fail(err.Error())
	}
	defer lockFile.Close()
	if err := syscall.Flock(int(lockFile.Fd()), syscall.LOCK_EX); err != nil {
		fail(err.Error())
	}
	defer syscall.Flock(int(lockFile.Fd()), syscall.LOCK_UN)

	pointer := filepath.Join(env, "current")
	current := "empty"
	if raw, err := os.ReadFile(pointer); err == nil {
		current = strings.TrimSpace(string(raw))
	}

	switch op {
	case "promote":
		require(len(args) == 2, "promote requires expected candidate")
		expected, candidate := args[0], args[1]
		require(current == expected, "stale approval")
		artifact(candidate)
		tmp, err := os.CreateTemp(env, "cur-*")
		require(err == nil, "temp file")
		_, _ = tmp.WriteString(candidate + "\n")
		tmpName := tmp.Name()
		_ = tmp.Close()
		require(os.Rename(tmpName, pointer) == nil, "rename")
		fmt.Println(env, current, "->", candidate)
	case "probe":
		pkg := artifact(current)
		sample, err := os.ReadFile(filepath.Join(env, "sample"))
		require(err == nil, "missing sample")
		cmd := exec.Command("python3", pkg)
		cmd.Stdin = bytes.NewReader(sample)
		out, err := cmd.Output()
		require(err == nil, "probe execution failed")
		res := strings.TrimSpace(string(out))
		fmt.Println(env, current, "observed", res)
		require(res == "100", "wrong report")
	default:
		fail("use promote or probe")
	}
}
