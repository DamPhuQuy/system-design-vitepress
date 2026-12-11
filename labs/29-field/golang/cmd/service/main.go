package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	field "system-design-labs/29-field/golang"
)

func main() {
	port := flag.Int("port", 0, "listen port")
	initDir := flag.Bool("init", false, "initialize directory")
	flag.Parse()
	if flag.NArg() != 1 {
		fmt.Fprintln(os.Stderr, "usage: service [--init] [--port N] <directory>")
		os.Exit(1)
	}
	root := flag.Arg(0)
	dbPath := filepath.Join(root, "site.db")
	if *initDir {
		if err := os.MkdirAll(root, 0o700); err != nil {
			panic(err)
		}
		if err := field.CreateDB(dbPath, time.Now().Unix()); err != nil {
			panic(err)
		}
		for site, tok := range field.Credentials() {
			_ = os.WriteFile(filepath.Join(root, site+".header"), []byte("Authorization: Bearer "+tok+"\n"), 0o600)
		}
	}
	tokens := map[string]string{}
	for _, site := range []string{"A", "B"} {
		raw, err := os.ReadFile(filepath.Join(root, site+".header"))
		if err != nil {
			panic(err)
		}
		fields := strings.Fields(string(raw))
		tokens[site] = fields[len(fields)-1]
	}
	_, actualPort, err := field.StartServer(dbPath, tokens, func() int64 { return time.Now().Unix() }, nil, *port)
	if err != nil {
		panic(err)
	}
	fmt.Printf("Listening at http://127.0.0.1:%d\n", actualPort)
	select {}
}
