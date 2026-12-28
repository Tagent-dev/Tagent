package detector

import "testing"

func inc(ns, svc, sev, status string) Incident {
	return Incident{Namespace: ns, Service: svc, Severity: sev, Status: status}
}

func TestRollupEmptyIsHealthyAndNonNil(t *testing.T) {
	r := ComputeRollup(nil)
	if r.Status != HealthHealthy || r.Active != 0 || r.Services == nil || r.Namespaces == nil {
		t.Fatalf("unexpected empty rollup: %+v", r)
	}
}

func TestRollupWorstSeverityWins(t *testing.T) {
	r := ComputeRollup([]Incident{
		inc("prod", "api", "medium", "active"),
		inc("prod", "api", "critical", "active"),
		inc("prod", "web", "low", "active"),
		inc("dev", "batch", "medium", "investigating"),
	})
	if r.Status != HealthCritical || r.Active != 4 {
		t.Fatalf("cluster should be critical with 4 active: %+v", r)
	}
	byName := map[string]ServiceHealth{}
	for _, s := range r.Services {
		byName[s.Namespace+"/"+s.Service] = s
	}
	if s := byName["prod/api"]; s.Status != HealthCritical || s.Active != 2 || s.Worst != "critical" {
		t.Fatalf("prod/api: %+v", s)
	}
	if s := byName["prod/web"]; s.Status != HealthDegraded {
		t.Fatalf("prod/web: %+v", s)
	}
	for _, n := range r.Namespaces {
		if n.Namespace == "prod" && (n.Status != HealthCritical || n.Services != 2 || n.Active != 3) {
			t.Fatalf("prod namespace: %+v", n)
		}
		if n.Namespace == "dev" && n.Status != HealthDegraded {
			t.Fatalf("dev namespace: %+v", n)
		}
	}
}

func TestRollupIgnoresResolved(t *testing.T) {
	r := ComputeRollup([]Incident{inc("prod", "api", "critical", "resolved")})
	if r.Status != HealthHealthy || r.Active != 0 || len(r.Services) != 0 {
		t.Fatalf("resolved incidents must not count: %+v", r)
	}
}

func TestRollupUnknownSeverityIsStillDegraded(t *testing.T) {
	r := ComputeRollup([]Incident{inc("prod", "api", "", "active")})
	if r.Status != HealthDegraded {
		t.Fatalf("an open incident with no severity should degrade health: %+v", r)
	}
}

func TestRollupIsSorted(t *testing.T) {
	r := ComputeRollup([]Incident{inc("b", "z", "low", "active"), inc("a", "y", "low", "active"), inc("a", "x", "low", "active")})
	got := []string{}
	for _, s := range r.Services {
		got = append(got, s.Namespace+"/"+s.Service)
	}
	want := []string{"a/x", "a/y", "b/z"}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("order %v, want %v", got, want)
		}
	}
}
