package detector

import "sort"

// Health states, worst last.
const (
	HealthHealthy  = "healthy"
	HealthDegraded = "degraded"
	HealthCritical = "critical"
)

// ServiceHealth is the rolled-up state of one service in one namespace.
type ServiceHealth struct {
	Namespace string `json:"namespace"`
	Service   string `json:"service"`
	Status    string `json:"status"`
	Active    int    `json:"active_incidents"`
	Worst     string `json:"worst_severity,omitempty"`
}

// NamespaceHealth is the rolled-up state of one namespace.
type NamespaceHealth struct {
	Namespace string `json:"namespace"`
	Status    string `json:"status"`
	Active    int    `json:"active_incidents"`
	Services  int    `json:"affected_services"`
}

// Rollup is the cluster health summary derived from open incidents only.
// It reports what the detector found. A cluster with no incidents is "healthy",
// which means "nothing detected", not "verified good".
type Rollup struct {
	Status     string            `json:"status"`
	Active     int               `json:"active_incidents"`
	Services   []ServiceHealth   `json:"services"`
	Namespaces []NamespaceHealth `json:"namespaces"`
}

var severityRank = map[string]int{"low": 1, "medium": 2, "high": 3, "critical": 4}

func healthFor(worst string) string {
	switch {
	case severityRank[worst] >= severityRank["high"]:
		return HealthCritical
	case severityRank[worst] >= 1:
		return HealthDegraded
	default:
		// An open incident with an unknown severity still means something is wrong.
		return HealthDegraded
	}
}

func worse(a, b string) string {
	order := map[string]int{HealthHealthy: 0, HealthDegraded: 1, HealthCritical: 2}
	if order[b] > order[a] {
		return b
	}
	return a
}

// ComputeRollup summarizes incidents. Resolved incidents are ignored.
func ComputeRollup(incidents []Incident) Rollup {
	type key struct{ ns, svc string }
	svc := map[key]*ServiceHealth{}
	ns := map[string]*NamespaceHealth{}
	r := Rollup{Status: HealthHealthy, Services: []ServiceHealth{}, Namespaces: []NamespaceHealth{}}

	for _, inc := range incidents {
		if inc.Status == "resolved" {
			continue
		}
		r.Active++
		k := key{inc.Namespace, inc.Service}
		s := svc[k]
		if s == nil {
			s = &ServiceHealth{Namespace: inc.Namespace, Service: inc.Service, Status: HealthHealthy}
			svc[k] = s
		}
		s.Active++
		if severityRank[inc.Severity] >= severityRank[s.Worst] {
			s.Worst = inc.Severity
		}
		s.Status = healthFor(s.Worst)
	}

	seenSvc := map[string]map[string]bool{}
	for _, s := range svc {
		r.Services = append(r.Services, *s)
		n := ns[s.Namespace]
		if n == nil {
			n = &NamespaceHealth{Namespace: s.Namespace, Status: HealthHealthy}
			ns[s.Namespace] = n
			seenSvc[s.Namespace] = map[string]bool{}
		}
		n.Active += s.Active
		n.Status = worse(n.Status, s.Status)
		if !seenSvc[s.Namespace][s.Service] {
			seenSvc[s.Namespace][s.Service] = true
			n.Services++
		}
		r.Status = worse(r.Status, s.Status)
	}
	for _, n := range ns {
		r.Namespaces = append(r.Namespaces, *n)
	}
	sort.Slice(r.Services, func(i, j int) bool {
		if r.Services[i].Namespace != r.Services[j].Namespace {
			return r.Services[i].Namespace < r.Services[j].Namespace
		}
		return r.Services[i].Service < r.Services[j].Service
	})
	sort.Slice(r.Namespaces, func(i, j int) bool { return r.Namespaces[i].Namespace < r.Namespaces[j].Namespace })
	return r
}
