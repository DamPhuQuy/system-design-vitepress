package main

import (
	"fmt"
	"os"
	"path/filepath"

	"system-design-labs/common/golang/sqlite"
)

func main() {
	sqlPath := filepath.Join("27-sre", "duplicates.sql")
	if _, err := os.Stat(sqlPath); err != nil {
		sqlPath = filepath.Join("..", "duplicates.sql")
	}
	queryBytes, err := os.ReadFile(sqlPath)
	if err != nil {
		panic(err)
	}
	query := string(queryBytes)

	db, err := sqlite.Open(":memory:")
	if err != nil {
		panic(err)
	}
	defer db.Close()

	if err := db.ExecScript(`
		CREATE TABLE booking(class_id INTEGER, seat_id INTEGER, status TEXT);
		INSERT INTO booking VALUES (1,2,'active'),(1,2,'cancelled'),(2,2,'active');
	`); err != nil {
		panic(err)
	}
	rows, err := db.Query(query)
	if err != nil || len(rows) != 0 {
		panic("expected empty result on clean fixture")
	}
	if _, err := db.Exec("INSERT INTO booking VALUES (1,2,'active')"); err != nil {
		panic(err)
	}
	rows, err = db.Query(query)
	if err != nil || len(rows) != 1 || rows[0].Int(0) != 1 || rows[0].Int(1) != 2 || rows[0].Int(2) != 2 {
		panic("expected (1,2,2) duplicate row")
	}
	fmt.Println("Clean and conflicting fixtures passed.")
}
