package main

import (
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
)

var processValue = 1

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--child" {
		processValue = 0
		fmt.Println(processValue)
		return
	}
	exe, err := os.Executable()
	if err != nil {
		panic(err)
	}
	out, err := exec.Command(exe, "--child").Output()
	if err != nil {
		panic(err)
	}
	childValue, err := strconv.Atoi(strings.TrimSpace(string(out)))
	if err != nil {
		panic(err)
	}
	if processValue != 1 || childValue != 0 {
		panic("unexpected process-state result")
	}
	fmt.Printf("parent private value=%d; child reported value=%d via pipe\n", processValue, childValue)
}
