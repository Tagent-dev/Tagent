package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// Claims carried in a session token. Account data is re-read from MongoDB on
// every request, so deleted accounts lose access immediately.
type Claims struct {
	Subject   string `json:"sub"`
	IsAdmin   bool   `json:"adm"`
	IssuedAt  int64  `json:"iat"`
	ExpiresAt int64  `json:"exp"`
	Issuer    string `json:"iss"`
}

var (
	ErrTokenInvalid = errors.New("invalid session token")
	ErrTokenExpired = errors.New("session expired")
)

const issuer = "tagent-api-gateway"

var b64 = base64.RawURLEncoding

// header for HS256 JWTs, pre-encoded.
var jwtHeader = b64.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))

// Signer issues and verifies HS256 JWTs.
type Signer struct {
	secret []byte
	ttl    time.Duration
}

// NewSigner requires a secret of at least 32 bytes.
func NewSigner(secret string, ttl time.Duration) (*Signer, error) {
	if len(secret) < 32 {
		return nil, errors.New("JWT secret must be at least 32 characters")
	}
	return &Signer{secret: []byte(secret), ttl: ttl}, nil
}

// TTL returns the session lifetime.
func (s *Signer) TTL() time.Duration { return s.ttl }

// Issue creates a signed token for an account.
func (s *Signer) Issue(a *Account) (string, error) {
	now := time.Now()
	payload, err := json.Marshal(Claims{
		Subject: a.ID, IsAdmin: a.IsAdmin, Issuer: issuer,
		IssuedAt: now.Unix(), ExpiresAt: now.Add(s.ttl).Unix(),
	})
	if err != nil {
		return "", err
	}
	unsigned := jwtHeader + "." + b64.EncodeToString(payload)
	return unsigned + "." + s.sign(unsigned), nil
}

// Verify checks signature, algorithm and expiry.
func (s *Signer) Verify(token string) (*Claims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 || parts[0] != jwtHeader {
		return nil, ErrTokenInvalid
	}
	expected := s.sign(parts[0] + "." + parts[1])
	if !hmac.Equal([]byte(expected), []byte(parts[2])) {
		return nil, ErrTokenInvalid
	}
	raw, err := b64.DecodeString(parts[1])
	if err != nil {
		return nil, ErrTokenInvalid
	}
	var c Claims
	if err := json.Unmarshal(raw, &c); err != nil || c.Subject == "" || c.Issuer != issuer {
		return nil, ErrTokenInvalid
	}
	if time.Now().Unix() >= c.ExpiresAt {
		return nil, ErrTokenExpired
	}
	return &c, nil
}

func (s *Signer) sign(data string) string {
	m := hmac.New(sha256.New, s.secret)
	m.Write([]byte(data))
	return b64.EncodeToString(m.Sum(nil))
}
