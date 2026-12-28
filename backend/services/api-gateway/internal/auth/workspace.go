package auth

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

const workspaceSingleton = "workspace"

var ErrVersionConflict = errors.New("workspace settings were changed by another user")

// WorkspaceSettings contains non-secret workspace profile fields. Empty strings
// mean "not configured"; the API never invents organization/domain/locale data.
type WorkspaceSettings struct {
	ID                  string    `bson:"_id" json:"-"`
	WorkspaceID         string    `bson:"workspace_id" json:"workspace_id"`
	Name                string    `bson:"name" json:"name"`
	Company             string    `bson:"company" json:"company"`
	CustomDomain        string    `bson:"custom_domain" json:"custom_domain"`
	PrimaryContactEmail string    `bson:"primary_contact_email" json:"primary_contact_email"`
	Timezone            string    `bson:"timezone" json:"timezone"`
	Locale              string    `bson:"locale" json:"locale"`
	Version             int64     `bson:"version" json:"version"`
	CreatedAt           time.Time `bson:"created_at" json:"created_at"`
	UpdatedAt           time.Time `bson:"updated_at" json:"updated_at"`
	UpdatedBy           string    `bson:"updated_by" json:"updated_by"`
}

type WorkspacePatch struct {
	Version             int64  `json:"version"`
	Name                string `json:"name"`
	Company             string `json:"company"`
	CustomDomain        string `json:"custom_domain"`
	PrimaryContactEmail string `json:"primary_contact_email"`
	Timezone            string `json:"timezone"`
	Locale              string `json:"locale"`
}

func validateWorkspacePatch(p WorkspacePatch) error {
	if p.Version < 1 {
		return fmt.Errorf("version is required")
	}
	fields := map[string]string{"workspace name": p.Name, "company": p.Company, "custom domain": p.CustomDomain, "timezone": p.Timezone, "locale": p.Locale}
	for label, value := range fields {
		if len(strings.TrimSpace(value)) > maxFieldLen {
			return fmt.Errorf("%s is too long", label)
		}
	}
	if strings.TrimSpace(p.PrimaryContactEmail) != "" {
		if _, err := mail.ParseAddress(strings.TrimSpace(p.PrimaryContactEmail)); err != nil {
			return fmt.Errorf("primary contact email is invalid")
		}
	}
	if d := strings.TrimSpace(p.CustomDomain); d != "" && (strings.ContainsAny(d, "/:@ ") || !strings.Contains(d, ".")) {
		return fmt.Errorf("custom domain must be a hostname")
	}
	return nil
}

func workspaceDefaults(admin *Account) WorkspaceSettings {
	name := strings.TrimSpace(admin.Company)
	if name == "" {
		name = strings.TrimSpace(admin.Name)
	}
	return WorkspaceSettings{Name: name, Company: strings.TrimSpace(admin.Company), PrimaryContactEmail: normalizeEmail(admin.Email)}
}
func (s *Store) Workspace(ctx context.Context) (*WorkspaceSettings, error) {
	var w WorkspaceSettings
	err := s.workspace.FindOne(ctx, bson.M{"_id": workspaceSingleton}).Decode(&w)
	if err == nil {
		return &w, nil
	}
	if !errors.Is(err, mongo.ErrNoDocuments) {
		return nil, err
	}
	admin, err := s.Admin(ctx)
	if err != nil {
		return nil, err
	}
	id, err := RandomToken(10)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	w = workspaceDefaults(admin)
	w.ID = workspaceSingleton
	w.WorkspaceID = "org_" + id
	w.Version = 1
	w.CreatedAt = now
	w.UpdatedAt = now
	w.UpdatedBy = admin.ID
	_, err = s.workspace.InsertOne(ctx, w)
	if mongo.IsDuplicateKeyError(err) {
		return s.Workspace(ctx)
	}
	return &w, err
}

func (s *Store) UpdateWorkspace(ctx context.Context, p WorkspacePatch, actor string) (*WorkspaceSettings, error) {
	if err := validateWorkspacePatch(p); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	set := bson.M{"name": strings.TrimSpace(p.Name), "company": strings.TrimSpace(p.Company), "custom_domain": strings.ToLower(strings.TrimSpace(p.CustomDomain)), "primary_contact_email": normalizeEmail(p.PrimaryContactEmail), "timezone": strings.TrimSpace(p.Timezone), "locale": strings.TrimSpace(p.Locale), "updated_at": now, "updated_by": actor}
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)
	var w WorkspaceSettings
	err := s.workspace.FindOneAndUpdate(ctx, bson.M{"_id": workspaceSingleton, "version": p.Version}, bson.M{"$set": set, "$inc": bson.M{"version": 1}}, opts).Decode(&w)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, ErrVersionConflict
	}
	return &w, err
}

func (s *Store) ResetWorkspace(ctx context.Context, version int64, actor string) (*WorkspaceSettings, error) {
	admin, err := s.Admin(ctx)
	if err != nil {
		return nil, err
	}
	d := workspaceDefaults(admin)
	return s.UpdateWorkspace(ctx, WorkspacePatch{Version: version, Name: d.Name, Company: d.Company, PrimaryContactEmail: d.PrimaryContactEmail}, actor)
}
