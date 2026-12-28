package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/sts"
	"github.com/gin-gonic/gin"
	"github.com/tagent-ai/tagent/backend/services/cloud/internal/awsconn"
	"github.com/tagent-ai/tagent/backend/services/cloud/internal/host"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
)

func envOr(k, d string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return d
}

func namespace() string {
	if v := strings.TrimSpace(os.Getenv("TAGENT_NAMESPACE")); v != "" {
		return v
	}
	if b, err := os.ReadFile("/var/run/secrets/kubernetes.io/serviceaccount/namespace"); err == nil {
		return strings.TrimSpace(string(b))
	}
	return "default"
}

func kube() (kubernetes.Interface, error) {
	cfg, err := rest.InClusterConfig()
	if err != nil {
		path := os.Getenv("KUBECONFIG")
		if path == "" {
			home, _ := os.UserHomeDir()
			path = filepath.Join(home, ".kube", "config")
		}
		if cfg, err = clientcmd.BuildConfigFromFlags("", path); err != nil {
			return nil, fmt.Errorf("kubernetes client: %w", err)
		}
	}
	return kubernetes.NewForConfig(cfg)
}

func main() {
	client, err := kube()
	if err != nil {
		log.Fatalf("cloud service cannot start: %v", err)
	}
	h := awsconn.Handler{
		Store:        awsconn.NewK8sStore(client, namespace()),
		Manager:      awsconn.Manager{Factory: awsconn.STSFactory},
		PrincipalARN: envOr("AWS_PRINCIPAL_ARN", ""),
		TemplateURL:  envOr("AWS_CONNECTOR_TEMPLATE_URL", ""),
		SelfRoleARN:  envOr("AWS_SELF_ROLE_ARN", ""),
	}
	if h.TemplateURL != "" && !awsconn.ValidTemplateURL(h.TemplateURL) {
		log.Printf("WARNING: AWS_CONNECTOR_TEMPLATE_URL is not an https S3 URL; one-click launch disabled")
		h.TemplateURL = ""
	}
	r := gin.New()
	r.Use(gin.Recovery())
	r.GET("/health", func(c *gin.Context) { c.JSON(200, gin.H{"status": "healthy", "service": "tagent-cloud"}) })
	h.Register(r.Group("/cloud"))
	det := &host.Detector{Kube: client, VerifyAWS: verifyAWS}
	r.GET("/cloud/host", func(c *gin.Context) {
		got, err := det.Get(c.Request.Context(), c.Query("refresh") == "1")
		if err != nil {
			c.JSON(503, gin.H{"error": err.Error()})
			return
		}
		c.JSON(200, got)
	})
	port := envOr("PORT", "8087")
	log.Printf("Tagent cloud service on :%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatal(err)
	}
}

// verifyAWS asks STS who the pod is (GetCallerIdentity needs no permissions).
// The default chain covers IRSA, EKS Pod Identity and the node role.
func verifyAWS(ctx context.Context, region string) (string, string, error) {
	if region == "" {
		region = envOr("AWS_REGION", "us-east-1")
	}
	cfg, err := config.LoadDefaultConfig(ctx, config.WithRegion(region))
	if err != nil {
		return "", "", err
	}
	out, err := sts.NewFromConfig(cfg).GetCallerIdentity(ctx, &sts.GetCallerIdentityInput{})
	if err != nil {
		return "", "", err
	}
	return deref(out.Account), deref(out.Arn), nil
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
