package awsconn

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/cloudformation"
	cftypes "github.com/aws/aws-sdk-go-v2/service/cloudformation/types"
	"k8s.io/client-go/kubernetes/fake"
)

const goodRole = "arn:aws:iam::123456789012:role/tagent/tagent-connector"

func acct() Account {
	return Account{Name: "prod", RoleARN: goodRole, ExternalID: "0123456789abcdef0123456789abcdef", Region: "us-east-1"}
}

func TestValidate(t *testing.T) {
	if err := acct().Validate(); err != nil {
		t.Fatalf("valid account rejected: %v", err)
	}
	bad := []Account{
		{Name: "Bad Name", RoleARN: goodRole, ExternalID: acct().ExternalID, Region: "us-east-1"},
		{Name: "prod", RoleARN: "AKIAIOSFODNN7EXAMPLE", ExternalID: acct().ExternalID, Region: "us-east-1"},
		{Name: "prod", RoleARN: goodRole, ExternalID: "short", Region: "us-east-1"},
		{Name: "prod", RoleARN: goodRole, ExternalID: acct().ExternalID, Region: "nowhere"},
	}
	for i, b := range bad {
		if b.Validate() == nil {
			t.Errorf("case %d should be rejected", i)
		}
	}
	if acct().AccountID() != "123456789012" {
		t.Error("account id not parsed")
	}
}

func TestK8sStoreRoundTrip(t *testing.T) {
	s := NewK8sStore(fake.NewSimpleClientset(), "tagent")
	ctx := context.Background()
	if err := s.Save(ctx, acct()); err != nil {
		t.Fatal(err)
	}
	if !errors.Is(s.Save(ctx, acct()), ErrExists) {
		t.Error("duplicate save must return ErrExists")
	}
	got, err := s.Get(ctx, "prod")
	if err != nil || got.RoleARN != goodRole || got.ExternalID != acct().ExternalID {
		t.Fatalf("get: %+v %v", got, err)
	}
	list, _ := s.List(ctx)
	if len(list) != 1 {
		t.Fatalf("list = %d", len(list))
	}
	if err := s.Delete(ctx, "prod"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Get(ctx, "prod"); !errors.Is(err, ErrNotFound) {
		t.Error("deleted account still found")
	}
}

type fakeCFN struct {
	stacks  []cftypes.Stack
	created *cloudformation.CreateStackInput
	deleted string
}

func (f *fakeCFN) CreateStack(_ context.Context, in *cloudformation.CreateStackInput, _ ...func(*cloudformation.Options)) (*cloudformation.CreateStackOutput, error) {
	f.created = in
	return &cloudformation.CreateStackOutput{}, nil
}
func (f *fakeCFN) DeleteStack(_ context.Context, in *cloudformation.DeleteStackInput, _ ...func(*cloudformation.Options)) (*cloudformation.DeleteStackOutput, error) {
	f.deleted = aws.ToString(in.StackName)
	return &cloudformation.DeleteStackOutput{}, nil
}
func (f *fakeCFN) DescribeStacks(_ context.Context, in *cloudformation.DescribeStacksInput, _ ...func(*cloudformation.Options)) (*cloudformation.DescribeStacksOutput, error) {
	if in.StackName == nil {
		return &cloudformation.DescribeStacksOutput{Stacks: f.stacks}, nil
	}
	for _, s := range f.stacks {
		if aws.ToString(s.StackName) == *in.StackName {
			return &cloudformation.DescribeStacksOutput{Stacks: []cftypes.Stack{s}}, nil
		}
	}
	return nil, errors.New("Stack does not exist")
}

func managed(name string) cftypes.Stack {
	return cftypes.Stack{StackName: aws.String(name), StackStatus: cftypes.StackStatusCreateComplete,
		Tags: []cftypes.Tag{{Key: aws.String("managed-by"), Value: aws.String("tagent")}}}
}

func mgr(f *fakeCFN) Manager {
	return Manager{Factory: func(context.Context, Account) (CFN, error) { return f, nil }}
}

func TestCreateUsesFixedTemplateAndTags(t *testing.T) {
	f := &fakeCFN{}
	st, err := mgr(f).Create(context.Background(), acct(), "bedrock-access", "arn:aws:iam::111111111111:role/tagent-pod")
	if err != nil || st.Name != "tagent-prod-bedrock-access" {
		t.Fatalf("create: %+v %v", st, err)
	}
	if !strings.Contains(aws.ToString(f.created.TemplateBody), "bedrock:InvokeModel") {
		t.Error("wrong template used")
	}
	if len(f.created.Tags) != 1 || aws.ToString(f.created.Tags[0].Value) != "tagent" {
		t.Error("stack must be tagged managed-by=tagent")
	}
	if _, err := mgr(f).Create(context.Background(), acct(), "../../etc/passwd", "x"); err == nil {
		t.Error("unknown kind must be rejected")
	}
}

func TestDeleteOnlyOwnedStacks(t *testing.T) {
	f := &fakeCFN{stacks: []cftypes.Stack{
		managed("tagent-prod-bedrock-access"),
		{StackName: aws.String("tagent-prod-foreign")}, // matches prefix but not tagged
	}}
	m := mgr(f)
	if err := m.Delete(context.Background(), acct(), "tagent-prod-bedrock-access"); err != nil || f.deleted == "" {
		t.Fatalf("owned stack should delete: %v", err)
	}
	f.deleted = ""
	for _, name := range []string{"tagent-prod-foreign", "prod-vpc", "tagent-other-bedrock-access", "tagent-prod-x; rm"} {
		if err := m.Delete(context.Background(), acct(), name); err == nil || f.deleted != "" {
			t.Errorf("%q must not be deleted", name)
		}
	}
}

func TestListFiltersToOwnedStacks(t *testing.T) {
	f := &fakeCFN{stacks: []cftypes.Stack{managed("tagent-prod-bedrock-access"), {StackName: aws.String("someone-elses")}}}
	list, err := mgr(f).List(context.Background(), acct())
	if err != nil || len(list) != 1 {
		t.Fatalf("list = %+v %v", list, err)
	}
}

func TestSanitizeHidesLongTokens(t *testing.T) {
	e := sanitize(errors.New("denied for 0123456789abcdef0123456789abcdef here"))
	if strings.Contains(e.Error(), "0123456789abcdef0123456789abcdef") {
		t.Error("external id leaked in error")
	}
}

func TestQuickCreateURL(t *testing.T) {
	tpl := "https://tagent-public.s3.us-east-1.amazonaws.com/connector/v1/connector.yaml"
	u := QuickCreateURL(tpl, "us-west-2", "arn:aws:iam::111111111111:role/tagent-pod", acct().ExternalID)
	for _, want := range []string{
		"https://us-west-2.console.aws.amazon.com/cloudformation/home?region=us-west-2#/stacks/create/review?",
		"stackName=tagent-connector", "param_ExternalId=" + acct().ExternalID, "param_TagentPrincipalArn=arn%3Aaws",
	} {
		if !strings.Contains(u, want) {
			t.Errorf("missing %q in %s", want, u)
		}
	}
	for _, bad := range []string{"", "http://x.s3.amazonaws.com/a.yaml", "https://evil.example.com/a.yaml", "https://x.s3.amazonaws.com/a.sh"} {
		if QuickCreateURL(bad, "us-east-1", "arn", acct().ExternalID) != "" {
			t.Errorf("template %q must be rejected", bad)
		}
	}
}
