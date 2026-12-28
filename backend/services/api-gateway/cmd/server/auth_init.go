package main

import (
	"context"
	"log"
	"time"

	"github.com/tagent-ai/tagent/backend/services/api-gateway/internal/auth"
)

// initAuth connects the MongoDB login store and the session signer.
// Missing config degrades gracefully: auth routes answer 503 instead of
// crashing the gateway.
func initAuth() *auth.Service {
	var signer *auth.Signer
	secret := envOr("JWT_SECRET", "")
	ttl, err := time.ParseDuration(envOr("SESSION_TTL", "12h"))
	if err != nil || ttl <= 0 {
		ttl = 12 * time.Hour
	}
	if s, err := auth.NewSigner(secret, ttl); err != nil {
		log.Printf("WARNING: login disabled: %v (set JWT_SECRET)", err)
	} else {
		signer = s
	}

	var store *auth.Store
	uri := envOr("MONGODB_URI", "")
	if uri == "" {
		log.Printf("  MongoDB:     disabled (MONGODB_URI not set), login unavailable")
	} else {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		st, err := auth.Connect(ctx, uri, envOr("MONGODB_DATABASE", "tagent"))
		if err != nil {
			log.Printf("WARNING: MongoDB init failed, login unavailable: %v", err)
		} else {
			store = st
			log.Printf("  MongoDB:     connected (login store)")
		}
	}
	return auth.NewService(store, signer)
}
