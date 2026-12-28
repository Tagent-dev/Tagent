package workloads

import (
	"context"
	"fmt"
	"strings"

	authv1 "k8s.io/api/authorization/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

// RBAC analyzer. Answers "can this subject do this?" by asking the API server
// (SubjectAccessReview), so aggregated roles, built-in bindings and webhook
// authorizers are all taken into account. Nothing is inferred locally.

// Subject identifies who is being checked.
type Subject struct {
	Kind      string `json:"kind"` // User, Group or ServiceAccount
	Name      string `json:"name"`
	Namespace string `json:"namespace,omitempty"` // ServiceAccount only
}

// Check is one permission question.
type Check struct {
	Verb        string `json:"verb"`
	Group       string `json:"group,omitempty"`
	Resource    string `json:"resource"`
	Subresource string `json:"subresource,omitempty"`
	Namespace   string `json:"namespace,omitempty"` // empty = cluster-wide
	Label       string `json:"label,omitempty"`
}

// CheckResult is the API server's answer to one Check.
type CheckResult struct {
	Check
	Allowed bool   `json:"allowed"`
	Denied  bool   `json:"denied,omitempty"`
	Reason  string `json:"reason,omitempty"`
	Error   string `json:"error,omitempty"`
}

// SensitiveChecks are the questions most worth asking about any subject.
// They are privilege-escalation and data-exposure paths, not a risk score.
var SensitiveChecks = []Check{
	{Label: "Read secrets", Verb: "get", Resource: "secrets"},
	{Label: "List secrets", Verb: "list", Resource: "secrets"},
	{Label: "Exec into pods", Verb: "create", Resource: "pods", Subresource: "exec"},
	{Label: "Create pods", Verb: "create", Resource: "pods"},
	{Label: "Delete pods", Verb: "delete", Resource: "pods"},
	{Label: "Modify deployments", Verb: "update", Group: "apps", Resource: "deployments"},
	{Label: "Create role bindings", Verb: "create", Group: "rbac.authorization.k8s.io", Resource: "clusterrolebindings"},
	{Label: "Escalate roles", Verb: "escalate", Group: "rbac.authorization.k8s.io", Resource: "clusterroles"},
	{Label: "Impersonate users", Verb: "impersonate", Resource: "users"},
	{Label: "Read nodes", Verb: "get", Resource: "nodes"},
	{Label: "Everything (cluster-admin)", Verb: "*", Group: "*", Resource: "*"},
}

// ValidateSubject rejects malformed input before it reaches the API server.
func ValidateSubject(s Subject) error {
	s.Name = strings.TrimSpace(s.Name)
	switch s.Kind {
	case "User", "Group":
		if s.Name == "" {
			return fmt.Errorf("name is required")
		}
	case "ServiceAccount":
		if s.Name == "" || strings.TrimSpace(s.Namespace) == "" {
			return fmt.Errorf("service accounts need a namespace and a name")
		}
	default:
		return fmt.Errorf("kind must be User, Group or ServiceAccount")
	}
	return nil
}

// CanI runs the checks for one subject and returns one result per check.
func CanI(ctx context.Context, c kubernetes.Interface, s Subject, checks []Check) ([]CheckResult, error) {
	if err := ValidateSubject(s); err != nil {
		return nil, err
	}
	out := make([]CheckResult, 0, len(checks))
	for _, ch := range checks {
		res := CheckResult{Check: ch}
		if strings.TrimSpace(ch.Verb) == "" || strings.TrimSpace(ch.Resource) == "" {
			res.Error = "verb and resource are required"
			out = append(out, res)
			continue
		}
		sar := &authv1.SubjectAccessReview{Spec: authv1.SubjectAccessReviewSpec{
			ResourceAttributes: &authv1.ResourceAttributes{
				Namespace: ch.Namespace, Verb: ch.Verb, Group: ch.Group,
				Resource: ch.Resource, Subresource: ch.Subresource,
			},
		}}
		switch s.Kind {
		case "User":
			sar.Spec.User = s.Name
		case "Group":
			sar.Spec.Groups = []string{s.Name}
		case "ServiceAccount":
			sar.Spec.User = fmt.Sprintf("system:serviceaccount:%s:%s", s.Namespace, s.Name)
			sar.Spec.Groups = []string{"system:serviceaccounts", "system:serviceaccounts:" + s.Namespace, "system:authenticated"}
		}
		r, err := c.AuthorizationV1().SubjectAccessReviews().Create(ctx, sar, metav1.CreateOptions{})
		if err != nil {
			res.Error = err.Error()
		} else {
			res.Allowed = r.Status.Allowed
			res.Denied = r.Status.Denied
			res.Reason = r.Status.Reason
			if r.Status.EvaluationError != "" {
				res.Error = r.Status.EvaluationError
			}
		}
		out = append(out, res)
	}
	return out, nil
}
