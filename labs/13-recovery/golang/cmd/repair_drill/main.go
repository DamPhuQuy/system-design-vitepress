package main

import (
	"flag"
	"fmt"
	"os"

	recovery "system-design-labs/13-recovery/golang"
)

func main() {
	out := flag.String("out", "recovery-drill-output", "output directory")
	flag.Parse()
	if err := recovery.RunDrill(*out); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
