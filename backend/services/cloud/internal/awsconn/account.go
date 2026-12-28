// Package awsconn connects Tagent to AWS accounts through an assumable IAM role
// (no static access keys) and manages Tagent-owned CloudFormation stacks.
package awsconn

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"

	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

const SecretPrefix = "tagent-cloud-aws-"

var (
	ErrNotFound = errors.New("account not found")
	ErrExists   = errors.New("account already exists")

	nameRe   = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$`)
	roleRe   = regexp.MustCompile(`^arn:aws(-[a-z]+)*:iam::\d{12}:role/[\w+=,.@/-]{1,512}$`)
	regionRe = regexp.MustCompile(`^[a-z]{2}(-[a-z]+)+-\d$`)
	extIDRe  = regexp.MustCompile(`^[A-Za-z0-9+=,.@:/-]{16,128}$`)
)

// Account is one connected AWS account. ExternalID is sensitive: it is stored
// in a Kubernetes Secret and never returned by the API after connection.
type Account struct {
	Name       string
	RoleARN    string
	ExternalID string
	Region     string
	CreatedAt  time.Time
}

// AccountID returns the 12-digit AWS account number taken from the role ARN.
func (a Account) AccountID() string {
	parts := strings.Split(a.RoleARN, ":")
	if len(parts) > 4 {
		return parts[4]
	}
	return ""
}

func (a Account) Validate() error {
	switch {
	case !nameRe.MatchString(a.Name):
		return errors.New("name must be 1-32 lowercase letters, digits or hyphens")
	case !roleRe.MatchString(a.RoleARN):
		return errors.New("role_arn must be an IAM role ARN such as arn:aws:iam::123456789012:role/tagent/tagent-connector")
	case !regionRe.MatchString(a.Region):
		return errors.New("region must look like us-east-1")
	case !extIDRe.MatchString(a.ExternalID):
		return errors.New("external_id is missing or malformed; request a new one from the bootstrap step")
	}
	return nil
}

// Store persists accounts. Production uses Kubernetes Secrets.
type Store interface {
	Save(ctx context.Context, a Account) error
	Get(ctx context.Context, name string) (Account, error)
	List(ctx context.Context) ([]Account, error)
	Delete(ctx context.Context, name string) error
}

// K8sStore keeps one Secret per account in the release namespace.
type K8sStore struct {
	client    kubernetes.Interface
	namespace string
}

func NewK8sStore(client kubernetes.Interface, namespace string) *K8sStore {
	if namespace == "" {
		namespace = "default"
	}
	return &K8sStore{client: client, namespace: namespace}
}

func (s *K8sStore) Save(ctx context.Context, a Account) error {
	secret := &corev1.Secret{
		ObjectMeta: metav1.ObjectMeta{
			Name: SecretPrefix + a.Name, Namespace: s.namespace,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "tagent",
				"tagent.ai/component":          "cloud-account",
				"tagent.ai/cloud":              "aws",
			},
		},
		Type: corev1.SecretTypeOpaque,
		Data: map[string][]byte{
			"role-arn":    []byte(a.RoleARN),
			"external-id": []byte(a.ExternalID),
			"region":      []byte(a.Region),
		},
	}
	_, err := s.client.CoreV1().Secrets(s.namespace).Create(ctx, secret, metav1.CreateOptions{})
	if apierrors.IsAlreadyExists(err) {
		return ErrExists
	}
	return err
}

func fromSecret(sec *corev1.Secret) Account {
	return Account{
		Name:       strings.TrimPrefix(sec.Name, SecretPrefix),
		RoleARN:    string(sec.Data["role-arn"]),
		ExternalID: string(sec.Data["external-id"]),
		Region:     string(sec.Data["region"]),
		CreatedAt:  sec.CreationTimestamp.Time,
	}
}

func (s *K8sStore) Get(ctx context.Context, name string) (Account, error) {
	if !nameRe.MatchString(name) {
		return Account{}, ErrNotFound
	}
	sec, err := s.client.CoreV1().Secrets(s.namespace).Get(ctx, SecretPrefix+name, metav1.GetOptions{})
	if apierrors.IsNotFound(err) {
		return Account{}, ErrNotFound
	}
	if err != nil {
		return Account{}, fmt.Errorf("read account secret: %w", err)
	}
	return fromSecret(sec), nil
}

func (s *K8sStore) List(ctx context.Context) ([]Account, error) {
	items, err := s.client.CoreV1().Secrets(s.namespace).List(ctx, metav1.ListOptions{
		LabelSelector: "tagent.ai/component=cloud-account,tagent.ai/cloud=aws",
	})
	if err != nil {
		return nil, fmt.Errorf("list account secrets: %w", err)
	}
	out := make([]Account, 0, len(items.Items))
	for i := range items.Items {
		out = append(out, fromSecret(&items.Items[i]))
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

func (s *K8sStore) Delete(ctx context.Context, name string) error {
	err := s.client.CoreV1().Secrets(s.namespace).Delete(ctx, SecretPrefix+name, metav1.DeleteOptions{})
	if apierrors.IsNotFound(err) {
		return ErrNotFound
	}
	return err
}
