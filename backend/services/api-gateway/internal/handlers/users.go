package handlers

import (
	"database/sql"
	"fmt"
	"log"

	_ "github.com/lib/pq"
)

// PostgreSQL is used for platform data (e.g. multi-cluster registry).
// Login details (admin + team accounts) live in MongoDB: see internal/auth.

var db *sql.DB

// GetDB returns the database connection (may be nil if not connected)
func GetDB() *sql.DB {
	return db
}

// InitDB connects to PostgreSQL.
func InitDB(databaseURL string) error {
	var err error
	db, err = sql.Open("postgres", databaseURL)
	if err != nil {
		return fmt.Errorf("failed to connect to database: %w", err)
	}
	if err := db.Ping(); err != nil {
		db = nil
		return fmt.Errorf("database ping failed: %w", err)
	}
	log.Println("PostgreSQL connected")
	return nil
}
