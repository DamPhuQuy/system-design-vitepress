package main

import (
	"flag"
	"fmt"
	"os"

	sre "system-design-labs/27-sre/golang"
)

func main() {
	out := flag.String("out", "", "output directory")
	action := flag.String("action", "rollback", "rollback or wait")
	flag.Parse()
	if *out == "" {
		fmt.Fprintln(os.Stderr, "usage: rehearse --out <dir> [--action rollback|wait]")
		os.Exit(1)
	}
	if err := sre.WriteCase(*out, *action); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
