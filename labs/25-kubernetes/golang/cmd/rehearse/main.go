package main

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	k8s "system-design-labs/25-kubernetes/golang"
)

func main() {
	preflight := false
	for _, a := range os.Args[1:] {
		if a == "--preflight" {
			preflight = true
		}
	}
	envMap := map[string]string{}
	for _, kv := range os.Environ() {
		if k, v, ok := strings.Cut(kv, "="); ok {
			envMap[k] = v
		}
	}
	env, err := k8s.LocalEnv(envMap, exec.LookPath, k8s.DefaultRun)
	if err != nil {
		fmt.Fprintln(os.Stderr, "Stopped.", err)
		os.Exit(1)
	}
	if preflight {
		fmt.Println("Local CLI checks passed.")
		return
	}
	buf := make([]byte, 6)
	_, _ = rand.Read(buf)
	name := "sd-rehearsal-" + hex.EncodeToString(buf)
	tmp, err := os.MkdirTemp("", "go-k8s-*")
	if err != nil {
		panic(err)
	}
	defer os.RemoveAll(tmp)
	manifest, _ := filepath.Abs(filepath.Join("25-kubernetes", "api.yaml"))
	if err := k8s.NewDrill(env, tmp, name).Execute(manifest); err != nil {
		fmt.Fprintln(os.Stderr, "Stopped.", err)
		os.Exit(1)
	}
}
