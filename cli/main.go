// Tagent CLI: command-line interface for Kubernetes AI SRE operations.
//
//	tagent incidents                       list active incidents
//	tagent incidents <id>                  show one incident
//	tagent analyze <incident-id | text>    ask the AI to analyze an incident or a question
//	tagent chat <message>                  ask the AI about your cluster
//	tagent status                          cluster health summary
//	tagent remediate <incident-id>         fix an incident (action inferred)
//	tagent remediate <action> <ns/name>    run an explicit action
//	tagent guardian                        Night Guardian status
//	tagent risks                           service risk scores
//	tagent version                         CLI version
//
// Set TAGENT_API_URL (or --api) to the API gateway and TAGENT_TOKEN to a session
// token when the gateway enforces authentication.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/fatih/color"
	"github.com/olekukonko/tablewriter"
	"github.com/spf13/cobra"
)

var version = "dev"

// CLI holds everything a command needs, so tests can point it at a fake server.
type CLI struct {
	apiURL string
	token  string
	client *http.Client
	out    io.Writer
	errOut io.Writer
}

// ===== API types =====

type Incident struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	Severity  string   `json:"severity"`
	Status    string   `json:"status"`
	Service   string   `json:"service"`
	Namespace string   `json:"namespace"`
	RootCause string   `json:"root_cause"`
	Evidence  []string `json:"evidence"`
}

type incidentListResponse struct {
	Incidents []Incident `json:"incidents"`
	Total     int        `json:"total"`
}

type analysisRequest struct {
	IncidentID string `json:"incident_id"`
	Title      string `json:"title,omitempty"`
	Service    string `json:"service,omitempty"`
	Namespace  string `json:"namespace,omitempty"`
}

type analysisResponse struct {
	IncidentID string `json:"incident_id"`
	Severity   string `json:"severity"`
	Summary    string `json:"summary"`
	Model      string `json:"model"`
}

type chatResponse struct {
	Response      string `json:"response"`
	Model         string `json:"model"`
	ContextSource string `json:"context_source"`
}

type remediationRequest struct {
	Action    string `json:"action"`
	Namespace string `json:"namespace"`
	Target    string `json:"target"`
	DryRun    bool   `json:"dry_run"`
	Reason    string `json:"reason,omitempty"`
}

type remediationResult struct {
	Action  string `json:"action"`
	Target  string `json:"target"`
	Status  string `json:"status"`
	Message string `json:"message"`
	DryRun  bool   `json:"dry_run"`
	Reason  string `json:"reason,omitempty"`
}

// ===== Entry point =====

func main() {
	cli := &CLI{
		apiURL: strings.TrimRight(os.Getenv("TAGENT_API_URL"), "/"),
		token:  os.Getenv("TAGENT_TOKEN"),
		client: &http.Client{Timeout: 60 * time.Second},
		out:    os.Stdout,
		errOut: os.Stderr,
	}
	if err := cli.Run(os.Args[1:]); err != nil {
		fmt.Fprintln(cli.errOut, "error:", err)
		os.Exit(1)
	}
}

// Run executes one command line. Flags live on the command tree, so repeated
// calls (and tests) do not share state.
func (c *CLI) Run(args []string) error {
	var apiFlag string
	var noColor bool

	root := &cobra.Command{
		Use:           "tagent",
		Short:         "Tagent: AI-powered Kubernetes SRE CLI",
		Long:          "Tagent CLI gives command-line access to your AI SRE platform.\nSet TAGENT_API_URL or use --api. Set TAGENT_TOKEN if the gateway requires sign-in.",
		SilenceUsage:  true,
		SilenceErrors: true,
	}
	root.SetOut(c.out)
	root.SetErr(c.errOut)
	root.SetArgs(args)
	root.PersistentFlags().StringVar(&apiFlag, "api", "", "API gateway URL (default http://localhost:8080)")
	root.PersistentFlags().BoolVar(&noColor, "no-color", false, "Disable colored output")
	root.PersistentPreRun = func(*cobra.Command, []string) {
		if apiFlag != "" {
			c.apiURL = strings.TrimRight(apiFlag, "/")
		}
		if noColor {
			color.NoColor = true
		}
	}

	root.AddCommand(
		c.incidentsCmd(), c.analyzeCmd(), c.chatCmd(), c.statusCmd(),
		c.remediateCmd(), c.guardianCmd(), c.risksCmd(), c.versionCmd(),
	)
	return root.Execute()
}

// ===== HTTP helpers =====

func (c *CLI) base() string {
	if c.apiURL != "" {
		return c.apiURL
	}
	return "http://localhost:8080"
}

func (c *CLI) do(method, path string, body any, out any) error {
	var reader io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(data)
	}
	req, err := http.NewRequest(method, c.base()+path, reader)
	if err != nil {
		return err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	client := c.client
	if client == nil {
		client = http.DefaultClient
	}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("cannot reach the API gateway at %s: %w", c.base(), err)
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return err
	}
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return fmt.Errorf("the gateway refused the request (%d). Set TAGENT_TOKEN to a valid session token", resp.StatusCode)
	}
	if resp.StatusCode >= 400 {
		return fmt.Errorf("%s %s returned %d: %s", method, path, resp.StatusCode, truncate(strings.TrimSpace(string(data)), 200))
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(data, out); err != nil {
		return fmt.Errorf("unexpected response from %s: %w", path, err)
	}
	return nil
}

func (c *CLI) get(path string, out any) error        { return c.do(http.MethodGet, path, nil, out) }
func (c *CLI) post(path string, body, out any) error { return c.do(http.MethodPost, path, body, out) }
func (c *CLI) printf(f string, a ...any)             { fmt.Fprintf(c.out, f, a...) }
func (c *CLI) println(a ...any)                      { fmt.Fprintln(c.out, a...) }
func (c *CLI) newTable(header []string) *tablewriter.Table {
	t := tablewriter.NewWriter(c.out)
	if header != nil {
		t.SetHeader(header)
	}
	t.SetBorder(false)
	t.SetColumnSeparator(" ")
	return t
}

// listIncidents returns live incidents.
func (c *CLI) listIncidents() ([]Incident, error) {
	var res incidentListResponse
	if err := c.get("/api/v1/incidents", &res); err != nil {
		return nil, err
	}
	return res.Incidents, nil
}

// findIncident looks an incident up by ID in the live list, then in stored incidents.
func (c *CLI) findIncident(id string) (*Incident, error) {
	list, err := c.listIncidents()
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].ID == id {
			return &list[i], nil
		}
	}
	var stored incidentListResponse
	if err := c.get("/api/v1/incidents/stored", &stored); err == nil {
		for i := range stored.Incidents {
			if stored.Incidents[i].ID == id {
				return &stored.Incidents[i], nil
			}
		}
	}
	return nil, fmt.Errorf("incident %s not found", id)
}

var incidentID = regexp.MustCompile(`^INC-[A-Za-z0-9-]+$`)

// ===== Commands =====

func (c *CLI) incidentsCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "incidents [id]",
		Short: "List active incidents or show one",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			if len(args) == 1 {
				inc, err := c.findIncident(args[0])
				if err != nil {
					return err
				}
				c.showIncident(inc)
				return nil
			}
			list, err := c.listIncidents()
			if err != nil {
				return err
			}
			if len(list) == 0 {
				c.println(color.GreenString("No active incidents. All clear."))
				return nil
			}
			c.printf("\nActive incidents (%d)\n\n", len(list))
			t := c.newTable([]string{"ID", "Severity", "Status", "Service", "Title"})
			for _, inc := range list {
				t.Append([]string{inc.ID, colorSeverity(inc.Severity), inc.Status, inc.Namespace + "/" + inc.Service, truncate(inc.Title, 50)})
			}
			t.Render()
			c.println()
			return nil
		},
	}
}

func (c *CLI) showIncident(inc *Incident) {
	c.printf("\nIncident %s\n", inc.ID)
	c.printf("  Title:      %s\n", inc.Title)
	c.printf("  Severity:   %s\n", colorSeverity(inc.Severity))
	c.printf("  Status:     %s\n", inc.Status)
	c.printf("  Service:    %s/%s\n", inc.Namespace, inc.Service)
	if inc.RootCause != "" {
		c.printf("  Root cause: %s\n", inc.RootCause)
	}
	if len(inc.Evidence) > 0 {
		c.println("  Evidence:")
		for _, e := range inc.Evidence {
			c.printf("    - %s\n", e)
		}
	}
	c.println()
}

func (c *CLI) analyzeCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "analyze <incident-id | question>",
		Short: "Ask the AI to analyze an incident or a problem",
		Args:  cobra.MinimumNArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			message := strings.Join(args, " ")

			if len(args) == 1 && incidentID.MatchString(args[0]) {
				inc, err := c.findIncident(args[0])
				if err != nil {
					return err
				}
				var structured analysisResponse
				if err := c.post("/api/v1/ai/analyze", analysisRequest{
					IncidentID: inc.ID, Title: inc.Title, Service: inc.Service, Namespace: inc.Namespace,
				}, &structured); err != nil {
					c.printf("Structured analysis unavailable: %v\n", err)
				} else {
					c.printf("\nAnalysis of %s (severity %s)\n  %s\n", structured.IncidentID, structured.Severity, structured.Summary)
				}
				message = fmt.Sprintf("Analyze incident %s: %s in %s/%s. Root cause: %s. Evidence: %s. What should I do?",
					inc.ID, inc.Title, inc.Namespace, inc.Service, inc.RootCause, strings.Join(inc.Evidence, "; "))
			}

			var chat chatResponse
			if err := c.post("/api/v1/ai/chat", map[string]string{"message": message}, &chat); err != nil {
				return err
			}
			c.printf("\nAI response (model %s, context %s):\n\n%s\n\n", chat.Model, chat.ContextSource, chat.Response)
			return nil
		},
	}
}

func (c *CLI) chatCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "chat <message>",
		Short: "Chat with the Tagent AI about your cluster",
		Args:  cobra.MinimumNArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			var chat chatResponse
			if err := c.post("/api/v1/ai/chat", map[string]string{"message": strings.Join(args, " ")}, &chat); err != nil {
				return err
			}
			c.println(chat.Response)
			return nil
		},
	}
}

func (c *CLI) statusCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "status",
		Short: "Show cluster health summary",
		RunE: func(_ *cobra.Command, _ []string) error {
			var s struct {
				TotalNodes       int `json:"total_nodes"`
				ReadyNodes       int `json:"ready_nodes"`
				TotalPods        int `json:"total_pods"`
				RunningPods      int `json:"running_pods"`
				FailedPods       int `json:"failed_pods"`
				TotalDeployments int `json:"total_deployments"`
				TotalServices    int `json:"total_services"`
			}
			if err := c.get("/api/v1/clusters", &s); err != nil {
				return err
			}
			health := "HEALTHY"
			if s.FailedPods > 0 {
				health = "DEGRADED"
			}
			if s.ReadyNodes < s.TotalNodes {
				health = "WARNING"
			}
			c.printf("\nCluster status: %s\n\n", health)
			t := c.newTable(nil)
			t.Append([]string{"Nodes", fmt.Sprintf("%d/%d ready", s.ReadyNodes, s.TotalNodes)})
			t.Append([]string{"Pods", fmt.Sprintf("%d running, %d failed, %d total", s.RunningPods, s.FailedPods, s.TotalPods)})
			t.Append([]string{"Deployments", fmt.Sprint(s.TotalDeployments)})
			t.Append([]string{"Services", fmt.Sprint(s.TotalServices)})
			t.Render()
			c.println()
			return nil
		},
	}
}

var podInEvidence = regexp.MustCompile(`\bPod ([a-z0-9.-]+)/([a-z0-9.-]+)`)

// planFromIncident infers a restart-pod action from the incident's evidence.
// It refuses to guess when the evidence names no pod.
func planFromIncident(inc *Incident) (remediationRequest, error) {
	for _, e := range inc.Evidence {
		if m := podInEvidence.FindStringSubmatch(e); m != nil {
			return remediationRequest{Action: "restart-pod", Namespace: m[1], Target: m[2],
				Reason: fmt.Sprintf("Incident %s: %s", inc.ID, inc.Title)}, nil
		}
	}
	return remediationRequest{}, fmt.Errorf("incident %s names no pod in its evidence; run: tagent remediate <action> <namespace>/<name>", inc.ID)
}

func (c *CLI) remediateCmd() *cobra.Command {
	var namespace, target, reason string
	var dryRun bool

	cmd := &cobra.Command{
		Use:   "remediate <incident-id> | <action> <namespace>/<name>",
		Short: "Fix an incident or run a remediation action",
		Long: "Actions: restart-pod, scale-deployment\n\n" +
			"  tagent remediate INC-0001 --dry-run\n" +
			"  tagent remediate scale-deployment production/checkout-api --reason \"load spike\"\n" +
			"  tagent remediate restart-pod -n production -t checkout-api-7d8f4",
		Args: cobra.RangeArgs(1, 2),
		RunE: func(_ *cobra.Command, args []string) error {
			var req remediationRequest
			switch {
			case len(args) == 2:
				ns, name, ok := strings.Cut(args[1], "/")
				if !ok || ns == "" || name == "" {
					return fmt.Errorf("the target must look like <namespace>/<name>, got %q", args[1])
				}
				req = remediationRequest{Action: args[0], Namespace: ns, Target: name}
			case namespace != "" && target != "":
				req = remediationRequest{Action: args[0], Namespace: namespace, Target: target}
			case incidentID.MatchString(args[0]):
				inc, err := c.findIncident(args[0])
				if err != nil {
					return err
				}
				if req, err = planFromIncident(inc); err != nil {
					return err
				}
			default:
				return fmt.Errorf("give an incident ID, or an action with <namespace>/<name> (or -n and -t)")
			}
			req.DryRun = dryRun
			if reason != "" {
				req.Reason = reason
			}

			mode := "EXECUTE"
			if dryRun {
				mode = "DRY RUN"
			}
			c.printf("[%s] %s on %s/%s\n", mode, req.Action, req.Namespace, req.Target)

			var res remediationResult
			if err := c.post("/api/v1/remediation/execute", req, &res); err != nil {
				return err
			}
			switch {
			case res.DryRun || res.Status == "dry-run":
				c.printf("[DRY RUN] %s\n", res.Message)
			case res.Status == "success":
				c.printf("Done: %s\n", res.Message)
			default:
				return fmt.Errorf("remediation %s: %s", res.Status, res.Message)
			}
			return nil
		},
	}
	cmd.Flags().StringVarP(&namespace, "namespace", "n", "", "Target namespace")
	cmd.Flags().StringVarP(&target, "target", "t", "", "Target resource name")
	cmd.Flags().StringVar(&reason, "reason", "", "Why this action is being taken (kept in the audit log)")
	cmd.Flags().BoolVar(&dryRun, "dry-run", false, "Show what would happen without doing it")
	return cmd
}

func (c *CLI) guardianCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "guardian",
		Short: "Show Night Guardian status",
		RunE: func(_ *cobra.Command, _ []string) error {
			var s struct {
				Config struct {
					Enabled    bool    `json:"enabled"`
					AutoFix    bool    `json:"auto_fix"`
					Confidence float64 `json:"confidence"`
				} `json:"config"`
				RunCount    int    `json:"run_count"`
				ReportCount int    `json:"report_count"`
				Mode        string `json:"mode"`
			}
			if err := c.get("/api/v1/night-guardian/status", &s); err != nil {
				return err
			}
			state := "DISABLED"
			if s.Config.Enabled {
				state = "ENABLED"
			}
			c.printf("\nNight Guardian: %s\n\n", state)
			c.printf("  Mode:          %s\n  Auto-fix:      %v\n  Confidence:    %v\n  Runs:          %d\n  Reports:       %d\n\n",
				s.Mode, s.Config.AutoFix, s.Config.Confidence, s.RunCount, s.ReportCount)
			return nil
		},
	}
}

func (c *CLI) risksCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "risks",
		Short: "Show service risk scores",
		RunE: func(_ *cobra.Command, _ []string) error {
			var r struct {
				Services []struct {
					Service    string `json:"service"`
					Namespace  string `json:"namespace"`
					RiskScore  int    `json:"risk_score"`
					RiskLevel  string `json:"risk_level"`
					Prediction string `json:"prediction"`
				} `json:"services"`
			}
			if err := c.get("/api/v1/risks/scores", &r); err != nil {
				return err
			}
			t := c.newTable([]string{"Score", "Level", "Service", "Prediction"})
			rows := 0
			for _, s := range r.Services {
				if s.RiskScore == 0 {
					continue
				}
				t.Append([]string{fmt.Sprint(s.RiskScore), colorSeverity(s.RiskLevel), s.Namespace + "/" + s.Service, truncate(s.Prediction, 50)})
				rows++
			}
			if rows == 0 {
				c.println(color.GreenString("No risks detected."))
				return nil
			}
			c.printf("\nService risk scores (%d)\n\n", rows)
			t.Render()
			c.println()
			return nil
		},
	}
}

func (c *CLI) versionCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "version",
		Short: "Show CLI version",
		Run:   func(*cobra.Command, []string) { c.printf("tagent version %s\n", version) },
	}
}

// ===== Helpers =====

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n-3] + "..."
}

func colorSeverity(s string) string {
	switch s {
	case "critical":
		return color.RedString(s)
	case "high":
		return color.YellowString(s)
	case "medium":
		return color.CyanString(s)
	default:
		return s
	}
}
