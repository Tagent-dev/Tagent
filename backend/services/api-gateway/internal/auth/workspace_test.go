package auth

import "testing"

func TestValidateWorkspacePatch(t *testing.T) {
	valid := WorkspacePatch{Version: 1, Name: "Tagent", Company: "Acme", CustomDomain: "sre.example.com", PrimaryContactEmail: "sre@example.com", Timezone: "UTC", Locale: "en-US"}
	if err := validateWorkspacePatch(valid); err != nil {
		t.Fatal(err)
	}
	cases := []WorkspacePatch{{}, {Version: 1, PrimaryContactEmail: "bad"}, {Version: 1, CustomDomain: "https://bad/path"}}
	for _, c := range cases {
		if err := validateWorkspacePatch(c); err == nil {
			t.Fatalf("expected error: %+v", c)
		}
	}
}
func TestWorkspaceDefaultsUseRealAdminData(t *testing.T) {
	d := workspaceDefaults(&Account{Name: "Admin", Company: "Acme", Email: "ADMIN@EXAMPLE.COM"})
	if d.Name != "Acme" || d.Company != "Acme" || d.PrimaryContactEmail != "admin@example.com" {
		t.Fatalf("defaults=%+v", d)
	}
}
