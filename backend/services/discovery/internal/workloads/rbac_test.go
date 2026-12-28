package workloads

import (
	"context"
	"testing"

	authv1 "k8s.io/api/authorization/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/client-go/kubernetes/fake"
	k8stesting "k8s.io/client-go/testing"
)

func fakeAuthorizer(allowUser string) *fake.Clientset {
	cs := fake.NewSimpleClientset()
	cs.PrependReactor("create", "subjectaccessreviews", func(a k8stesting.Action) (bool, runtime.Object, error) {
		sar := a.(k8stesting.CreateAction).GetObject().(*authv1.SubjectAccessReview)
		allowed := sar.Spec.User == allowUser && sar.Spec.ResourceAttributes.Resource == "pods"
		return true, &authv1.SubjectAccessReview{Status: authv1.SubjectAccessReviewStatus{Allowed: allowed, Reason: "test"}}, nil
	})
	return cs
}

func TestCanIServiceAccount(t *testing.T) {
	cs := fakeAuthorizer("system:serviceaccount:prod:app")
	res, err := CanI(context.Background(), cs, Subject{Kind: "ServiceAccount", Namespace: "prod", Name: "app"},
		[]Check{{Verb: "get", Resource: "pods"}, {Verb: "get", Resource: "secrets"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(res) != 2 || !res[0].Allowed || res[1].Allowed {
		t.Fatalf("unexpected results: %+v", res)
	}
}

func TestCanIRejectsBadInput(t *testing.T) {
	cs := fakeAuthorizer("x")
	for _, s := range []Subject{{Kind: "Robot", Name: "a"}, {Kind: "User"}, {Kind: "ServiceAccount", Name: "a"}} {
		if _, err := CanI(context.Background(), cs, s, SensitiveChecks); err == nil {
			t.Fatalf("expected an error for %+v", s)
		}
	}
	res, _ := CanI(context.Background(), cs, Subject{Kind: "User", Name: "a"}, []Check{{Verb: "get"}})
	if len(res) != 1 || res[0].Error == "" {
		t.Fatalf("missing resource should be reported per check: %+v", res)
	}
}
