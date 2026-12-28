package awsconn

import (
	"context"
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/credentials/stscreds"
	"github.com/aws/aws-sdk-go-v2/service/cloudformation"
	cftypes "github.com/aws/aws-sdk-go-v2/service/cloudformation/types"
	"github.com/aws/aws-sdk-go-v2/service/sts"
)

//go:embed templates/connector.yaml
var ConnectorTemplate string

//go:embed templates/bedrock-access.yaml
var bedrockTemplate string

// Kinds of stack Tagent can create. Each maps to an embedded template.
var stackKinds = map[string]string{"bedrock-access": bedrockTemplate}

var stackNameRe = regexp.MustCompile(`^tagent-[a-z0-9-]{1,60}$`)

// Stack is the safe, non-secret view of a CloudFormation stack.
type Stack struct {
	Name    string            `json:"name"`
	Status  string            `json:"status"`
	Reason  string            `json:"reason,omitempty"`
	Outputs map[string]string `json:"outputs,omitempty"`
}

// CFN is the CloudFormation surface Tagent uses.
type CFN interface {
	CreateStack(ctx context.Context, in *cloudformation.CreateStackInput, o ...func(*cloudformation.Options)) (*cloudformation.CreateStackOutput, error)
	DeleteStack(ctx context.Context, in *cloudformation.DeleteStackInput, o ...func(*cloudformation.Options)) (*cloudformation.DeleteStackOutput, error)
	DescribeStacks(ctx context.Context, in *cloudformation.DescribeStacksInput, o ...func(*cloudformation.Options)) (*cloudformation.DescribeStacksOutput, error)
}

// Factory builds a CFN client that has assumed the account's role.
type Factory func(ctx context.Context, a Account) (CFN, error)

// STSFactory assumes the account role using the pod's own AWS identity
// (IRSA / EKS Pod Identity). No static keys are involved.
func STSFactory(ctx context.Context, a Account) (CFN, error) {
	base, err := config.LoadDefaultConfig(ctx, config.WithRegion(a.Region))
	if err != nil {
		return nil, fmt.Errorf("load pod AWS identity: %w", err)
	}
	provider := stscreds.NewAssumeRoleProvider(sts.NewFromConfig(base), a.RoleARN, func(o *stscreds.AssumeRoleOptions) {
		o.ExternalID = aws.String(a.ExternalID)
		o.RoleSessionName = "tagent"
	})
	base.Credentials = aws.NewCredentialsCache(provider)
	return cloudformation.NewFromConfig(base), nil
}

// Manager creates, lists and deletes Tagent-owned stacks.
type Manager struct{ Factory Factory }

func StackName(account, kind string) string { return "tagent-" + account + "-" + kind }

func (m Manager) client(ctx context.Context, a Account) (CFN, error) {
	if m.Factory == nil {
		return nil, errors.New("AWS identity is not configured")
	}
	return m.Factory(ctx, a)
}

// Verify proves the role can be assumed and CloudFormation is reachable.
func (m Manager) Verify(ctx context.Context, a Account) error {
	c, err := m.client(ctx, a)
	if err != nil {
		return err
	}
	if _, err = c.DescribeStacks(ctx, &cloudformation.DescribeStacksInput{StackName: aws.String("tagent-connectivity-probe")}); err != nil &&
		!strings.Contains(err.Error(), "does not exist") {
		return fmt.Errorf("cannot use role: %w", sanitize(err))
	}
	return nil
}

// Create deploys a known template. principalARN is the Tagent pod role the new
// IAM role will trust. The template is chosen from a fixed set, never from input.
func (m Manager) Create(ctx context.Context, a Account, kind, principalARN string) (Stack, error) {
	tpl, ok := stackKinds[kind]
	if !ok {
		return Stack{}, fmt.Errorf("unknown stack kind %q", kind)
	}
	c, err := m.client(ctx, a)
	if err != nil {
		return Stack{}, err
	}
	name := StackName(a.Name, kind)
	_, err = c.CreateStack(ctx, &cloudformation.CreateStackInput{
		StackName:    aws.String(name),
		TemplateBody: aws.String(tpl),
		Capabilities: []cftypes.Capability{cftypes.CapabilityCapabilityNamedIam},
		Parameters: []cftypes.Parameter{
			{ParameterKey: aws.String("TagentPrincipalArn"), ParameterValue: aws.String(principalARN)},
			{ParameterKey: aws.String("ExternalId"), ParameterValue: aws.String(a.ExternalID)},
		},
		Tags: []cftypes.Tag{{Key: aws.String("managed-by"), Value: aws.String("tagent")}},
	})
	if err != nil {
		return Stack{}, fmt.Errorf("create stack: %w", sanitize(err))
	}
	return Stack{Name: name, Status: "CREATE_IN_PROGRESS"}, nil
}

// List returns only stacks tagged managed-by=tagent with the tagent- prefix.
func (m Manager) List(ctx context.Context, a Account) ([]Stack, error) {
	c, err := m.client(ctx, a)
	if err != nil {
		return nil, err
	}
	out, err := c.DescribeStacks(ctx, &cloudformation.DescribeStacksInput{})
	if err != nil {
		return nil, fmt.Errorf("list stacks: %w", sanitize(err))
	}
	var res []Stack
	for _, s := range out.Stacks {
		if s.StackName != nil && ownedStack(s) && strings.HasPrefix(*s.StackName, "tagent-"+a.Name+"-") {
			res = append(res, toStack(s))
		}
	}
	return res, nil
}

// Delete removes one stack after confirming Tagent owns it.
func (m Manager) Delete(ctx context.Context, a Account, name string) error {
	if !stackNameRe.MatchString(name) || !strings.HasPrefix(name, "tagent-"+a.Name+"-") {
		return errors.New("stack is not managed by Tagent for this account")
	}
	c, err := m.client(ctx, a)
	if err != nil {
		return err
	}
	d, err := c.DescribeStacks(ctx, &cloudformation.DescribeStacksInput{StackName: aws.String(name)})
	if err != nil {
		return fmt.Errorf("find stack: %w", sanitize(err))
	}
	if len(d.Stacks) == 0 || !ownedStack(d.Stacks[0]) {
		return errors.New("stack is not managed by Tagent")
	}
	if _, err = c.DeleteStack(ctx, &cloudformation.DeleteStackInput{StackName: aws.String(name)}); err != nil {
		return fmt.Errorf("delete stack: %w", sanitize(err))
	}
	return nil
}

func ownedStack(s cftypes.Stack) bool {
	for _, t := range s.Tags {
		if aws.ToString(t.Key) == "managed-by" && aws.ToString(t.Value) == "tagent" {
			return true
		}
	}
	return false
}

func toStack(s cftypes.Stack) Stack {
	st := Stack{Name: aws.ToString(s.StackName), Status: string(s.StackStatus), Reason: aws.ToString(s.StackStatusReason)}
	for _, o := range s.Outputs {
		if st.Outputs == nil {
			st.Outputs = map[string]string{}
		}
		st.Outputs[aws.ToString(o.OutputKey)] = aws.ToString(o.OutputValue)
	}
	return st
}

// sanitize keeps AWS error text but strips anything that looks like the External ID.
func sanitize(err error) error {
	return errors.New(regexp.MustCompile(`[A-Za-z0-9+=,.@:/-]{24,}`).ReplaceAllString(err.Error(), "[redacted]"))
}

// NewExternalID returns a random 32-character External ID.
func NewExternalID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
