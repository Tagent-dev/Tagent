// Package auth stores login details (admin + team accounts) in MongoDB and
// issues signed session tokens (JWT, HS256).
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"golang.org/x/crypto/bcrypt"
)

var (
	ErrNotFound      = errors.New("account not found")
	ErrDuplicate     = errors.New("an account with this email already exists")
	ErrAdminExists   = errors.New("admin already configured")
	ErrBadCredential = errors.New("invalid email or password")
	ErrPending       = errors.New("account is waiting for admin approval")
)

const bcryptCost = 12

// dummyHash is compared against when an email is unknown, so failed lookups
// take as long as real password checks.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("tagent-timing-equalizer"), bcryptCost)

// Account is one login identity. The single admin has IsAdmin=true.
type Account struct {
	ID              string   `bson:"_id" json:"id"`
	Name            string   `bson:"name" json:"name"`
	Email           string   `bson:"email" json:"email"`
	Phone           string   `bson:"phone" json:"phone"`
	Company         string   `bson:"company" json:"company"`
	Role            string   `bson:"role" json:"role"`
	ClusterName     string   `bson:"cluster_name" json:"cluster_name"`
	IsAdmin         bool     `bson:"is_admin" json:"is_admin"`
	Permissions     []string `bson:"permissions" json:"permissions"`
	PasswordHash    string   `bson:"password_hash" json:"-"`
	AccessTokenHash string   `bson:"access_token_hash,omitempty" json:"-"`
	AdminSingleton  string   `bson:"admin_singleton,omitempty" json:"-"`
	// JobTitle is free text from sign-up (e.g. "SRE"). Never used for permissions.
	JobTitle string `bson:"job_title,omitempty" json:"job_title"`
	// Pending is true for self sign-ups until an admin approves them.
	Pending   bool       `bson:"pending,omitempty" json:"pending"`
	CreatedAt time.Time  `bson:"created_at" json:"created_at"`
	LastLogin *time.Time `bson:"last_login,omitempty" json:"last_login"`
}

// HasPassword reports whether the account has finished activation.
func (a *Account) HasPassword() bool { return a.PasswordHash != "" }

// AuditEntry records a security-relevant action.
type AuditEntry struct {
	UserID    string    `bson:"user_id" json:"user_id"`
	UserName  string    `bson:"user_name" json:"user"`
	Action    string    `bson:"action" json:"action"`
	Details   string    `bson:"details" json:"details"`
	IPAddress string    `bson:"ip_address" json:"ip_address"`
	CreatedAt time.Time `bson:"created_at" json:"time"`
}

// Store wraps the MongoDB collections used for login data.
type Store struct {
	client    *mongo.Client
	accounts  *mongo.Collection
	audit     *mongo.Collection
	workspace *mongo.Collection
}

// Connect opens MongoDB, verifies it and ensures indexes.
func Connect(ctx context.Context, uri, database string) (*Store, error) {
	client, err := mongo.Connect(options.Client().ApplyURI(uri).SetServerSelectionTimeout(5 * time.Second))
	if err != nil {
		return nil, fmt.Errorf("mongodb connect: %w", err)
	}
	if err := client.Ping(ctx, nil); err != nil {
		_ = client.Disconnect(context.Background())
		return nil, fmt.Errorf("mongodb ping: %w", err)
	}
	db := client.Database(database)
	s := &Store{client: client, accounts: db.Collection("accounts"), audit: db.Collection("audit_log"), workspace: db.Collection("workspace_settings")}

	_, err = s.accounts.Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "email", Value: 1}}, Options: options.Index().SetUnique(true)},
		{Keys: bson.D{{Key: "access_token_hash", Value: 1}}, Options: options.Index().SetUnique(true).SetSparse(true)},
		// Guarantees at most one admin, even under concurrent setup requests.
		{Keys: bson.D{{Key: "admin_singleton", Value: 1}}, Options: options.Index().SetUnique(true).SetSparse(true)},
	})
	if err != nil {
		return nil, fmt.Errorf("mongodb indexes: %w", err)
	}
	_, err = s.audit.Indexes().CreateOne(ctx, mongo.IndexModel{Keys: bson.D{{Key: "created_at", Value: -1}}})
	if err != nil {
		return nil, fmt.Errorf("mongodb audit index: %w", err)
	}
	return s, nil
}

// Close disconnects from MongoDB.
func (s *Store) Close(ctx context.Context) error { return s.client.Disconnect(ctx) }

// Ping checks connectivity.
func (s *Store) Ping(ctx context.Context) error { return s.client.Ping(ctx, nil) }

func normalizeEmail(e string) string { return strings.ToLower(strings.TrimSpace(e)) }

// RandomToken returns n random bytes hex-encoded.
func RandomToken(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func hashAccessToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// HashPassword bcrypt-hashes a password.
func HashPassword(pw string) (string, error) {
	h, err := bcrypt.GenerateFromPassword([]byte(pw), bcryptCost)
	return string(h), err
}

// AdminExists reports whether setup has been completed.
func (s *Store) AdminExists(ctx context.Context) (bool, error) {
	n, err := s.accounts.CountDocuments(ctx, bson.M{"is_admin": true})
	return n > 0, err
}

// CreateAdmin creates the single admin account.
func (s *Store) CreateAdmin(ctx context.Context, a *Account, password string) error {
	hash, err := HashPassword(password)
	if err != nil {
		return err
	}
	id, err := RandomToken(12)
	if err != nil {
		return err
	}
	a.ID = id
	a.Email = normalizeEmail(a.Email)
	a.IsAdmin = true
	a.AdminSingleton = "admin"
	a.PasswordHash = hash
	a.Permissions = []string{"*"}
	a.CreatedAt = time.Now().UTC()
	if _, err := s.accounts.InsertOne(ctx, a); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			if exists, _ := s.AdminExists(ctx); exists {
				return ErrAdminExists
			}
			return ErrDuplicate
		}
		return err
	}
	return nil
}

// CreateMember creates a team account and returns its one-time access token.
func (s *Store) CreateMember(ctx context.Context, a *Account) (string, error) {
	id, err := RandomToken(12)
	if err != nil {
		return "", err
	}
	token, err := RandomToken(24)
	if err != nil {
		return "", err
	}
	a.ID = id
	a.Email = normalizeEmail(a.Email)
	a.IsAdmin = false
	a.AccessTokenHash = hashAccessToken(token)
	a.CreatedAt = time.Now().UTC()
	if _, err := s.accounts.InsertOne(ctx, a); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return "", ErrDuplicate
		}
		return "", err
	}
	return token, nil
}

// RegenerateAccessToken issues a fresh access link token for a member.
func (s *Store) RegenerateAccessToken(ctx context.Context, id string) (string, error) {
	token, err := RandomToken(24)
	if err != nil {
		return "", err
	}
	res, err := s.accounts.UpdateOne(ctx, bson.M{"_id": id, "is_admin": false},
		bson.M{"$set": bson.M{"access_token_hash": hashAccessToken(token)}})
	if err != nil {
		return "", err
	}
	if res.MatchedCount == 0 {
		return "", ErrNotFound
	}
	return token, nil
}

// Authenticate checks email + password and records the login time.
func (s *Store) Authenticate(ctx context.Context, email, password string) (*Account, error) {
	var a Account
	err := s.accounts.FindOne(ctx, bson.M{"email": normalizeEmail(email)}).Decode(&a)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			// Spend comparable time to avoid revealing which emails exist.
			_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(password))
			return nil, ErrBadCredential
		}
		return nil, err
	}
	if !a.HasPassword() || bcrypt.CompareHashAndPassword([]byte(a.PasswordHash), []byte(password)) != nil {
		return nil, ErrBadCredential
	}
	// Checked after the password so pending status isn't revealed to guessers.
	if a.Pending {
		return nil, ErrPending
	}
	s.touchLogin(ctx, a.ID)
	return &a, nil
}

// FindByAccessToken resolves a member from an access link token.
func (s *Store) FindByAccessToken(ctx context.Context, token string) (*Account, error) {
	if token == "" {
		return nil, ErrNotFound
	}
	var a Account
	err := s.accounts.FindOne(ctx, bson.M{"access_token_hash": hashAccessToken(token)}).Decode(&a)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	return &a, err
}

// Activate sets a member's password and consumes the access token.
func (s *Store) Activate(ctx context.Context, token, password string) (*Account, error) {
	a, err := s.FindByAccessToken(ctx, token)
	if err != nil {
		return nil, err
	}
	hash, err := HashPassword(password)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	_, err = s.accounts.UpdateOne(ctx, bson.M{"_id": a.ID}, bson.M{
		"$set":   bson.M{"password_hash": hash, "last_login": now},
		"$unset": bson.M{"access_token_hash": ""},
	})
	if err != nil {
		return nil, err
	}
	a.PasswordHash = hash
	a.LastLogin = &now
	return a, nil
}

// Get loads an account by ID.
func (s *Store) Get(ctx context.Context, id string) (*Account, error) {
	var a Account
	err := s.accounts.FindOne(ctx, bson.M{"_id": id}).Decode(&a)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	return &a, err
}

// Admin returns the admin account.
func (s *Store) Admin(ctx context.Context) (*Account, error) {
	var a Account
	err := s.accounts.FindOne(ctx, bson.M{"is_admin": true}).Decode(&a)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrNotFound
	}
	return &a, err
}

// ListMembers returns all non-admin accounts, newest first.
func (s *Store) ListMembers(ctx context.Context) ([]Account, error) {
	cur, err := s.accounts.Find(ctx, bson.M{"is_admin": false}, options.Find().SetSort(bson.D{{Key: "created_at", Value: -1}}))
	if err != nil {
		return nil, err
	}
	out := []Account{}
	if err := cur.All(ctx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

// DeleteMember removes a non-admin account.
func (s *Store) DeleteMember(ctx context.Context, id string) error {
	res, err := s.accounts.DeleteOne(ctx, bson.M{"_id": id, "is_admin": false})
	if err != nil {
		return err
	}
	if res.DeletedCount == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) touchLogin(ctx context.Context, id string) {
	_, _ = s.accounts.UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$set": bson.M{"last_login": time.Now().UTC()}})
}

// Audit writes an audit entry; failures are ignored so they never block auth.
func (s *Store) Audit(ctx context.Context, e AuditEntry) {
	e.CreatedAt = time.Now().UTC()
	_, _ = s.audit.InsertOne(ctx, e)
}

// RecentAudit returns the latest audit entries.
func (s *Store) RecentAudit(ctx context.Context, limit int64) ([]AuditEntry, error) {
	cur, err := s.audit.Find(ctx, bson.M{}, options.Find().SetSort(bson.D{{Key: "created_at", Value: -1}}).SetLimit(limit))
	if err != nil {
		return nil, err
	}
	out := []AuditEntry{}
	if err := cur.All(ctx, &out); err != nil {
		return nil, err
	}
	return out, nil
}

// CreateSignup creates a self-registered account. It is a Viewer and stays
// pending (cannot sign in) until an admin approves it.
func (s *Store) CreateSignup(ctx context.Context, a *Account, password string) error {
	hash, err := HashPassword(password)
	if err != nil {
		return err
	}
	id, err := RandomToken(12)
	if err != nil {
		return err
	}
	a.ID = id
	a.Email = normalizeEmail(a.Email)
	a.IsAdmin = false
	a.Pending = true
	a.Role = "Viewer"
	a.Permissions = []string{"view"}
	a.PasswordHash = hash
	a.CreatedAt = time.Now().UTC()
	if _, err := s.accounts.InsertOne(ctx, a); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return ErrDuplicate
		}
		return err
	}
	return nil
}

// Approve activates a pending account, optionally with a role.
func (s *Store) Approve(ctx context.Context, id, role string) (*Account, error) {
	set := bson.M{"pending": false}
	if role != "" {
		set["role"] = role
	}
	res, err := s.accounts.UpdateOne(ctx, bson.M{"_id": id, "is_admin": false, "pending": true}, bson.M{"$set": set})
	if err != nil {
		return nil, err
	}
	if res.MatchedCount == 0 {
		return nil, ErrNotFound
	}
	return s.Get(ctx, id)
}
