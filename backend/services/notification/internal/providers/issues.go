package providers

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
)

type jiraProvider struct{ providerBase }

func (*jiraProvider) ID() string   { return "jira" }
func (*jiraProvider) Name() string { return "Jira" }
func (p *jiraProvider) Test(ctx context.Context) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "base_url", "email", "api_token", "project_key")
	if err != nil {
		return failed(p.ID(), err)
	}
	headers := map[string]string{"Authorization": basicAuthorization(credentials["email"], credentials["api_token"])}
	myself, err := joinURL(credentials["base_url"], "rest/api/3/myself")
	if err != nil {
		return failed(p.ID(), err)
	}
	if err := p.request(ctx, http.MethodGet, myself, headers, nil, nil); err != nil {
		return failed(p.ID(), err)
	}
	project, err := joinURL(credentials["base_url"], "rest/api/3/project/"+url.PathEscape(credentials["project_key"]))
	if err != nil {
		return failed(p.ID(), err)
	}
	if err := p.request(ctx, http.MethodGet, project, headers, nil, nil); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), credentials["project_key"], 0), nil
}
func (p *jiraProvider) Send(ctx context.Context, message Message) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "base_url", "email", "api_token", "project_key")
	if err != nil {
		return failed(p.ID(), err)
	}
	endpoint, err := joinURL(credentials["base_url"], "rest/api/3/issue")
	if err != nil {
		return failed(p.ID(), err)
	}
	payload := map[string]any{"fields": map[string]any{"project": map[string]string{"key": credentials["project_key"]}, "summary": message.Title, "description": jiraDocument(message.Body), "issuetype": map[string]string{"name": value(credentials, "issue_type", "Task")}}}
	var response struct {
		Key string `json:"key"`
	}
	if err := p.request(ctx, http.MethodPost, endpoint, map[string]string{"Authorization": basicAuthorization(credentials["email"], credentials["api_token"])}, payload, &response); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), response.Key, 1), nil
}
func jiraDocument(text string) map[string]any {
	return map[string]any{"type": "doc", "version": 1, "content": []map[string]any{{"type": "paragraph", "content": []map[string]string{{"type": "text", "text": text}}}}}
}

type githubProvider struct{ providerBase }

func (*githubProvider) ID() string   { return "github" }
func (*githubProvider) Name() string { return "GitHub" }
func (p *githubProvider) Test(ctx context.Context) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "token", "owner", "repo")
	if err != nil {
		return failed(p.ID(), err)
	}
	endpoint, err := p.endpoint(credentials)
	if err != nil {
		return failed(p.ID(), err)
	}
	if err := p.request(ctx, http.MethodGet, endpoint, githubHeaders(credentials["token"]), nil, nil); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), credentials["owner"]+"/"+credentials["repo"], 0), nil
}
func (p *githubProvider) Send(ctx context.Context, message Message) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "token", "owner", "repo")
	if err != nil {
		return failed(p.ID(), err)
	}
	base, err := p.endpoint(credentials)
	if err != nil {
		return failed(p.ID(), err)
	}
	var response struct {
		Number  int    `json:"number"`
		HTMLURL string `json:"html_url"`
	}
	if err := p.request(ctx, http.MethodPost, base+"/issues", githubHeaders(credentials["token"]), map[string]string{"title": message.Title, "body": message.Body}, &response); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), fmt.Sprintf("%d", response.Number), 1), nil
}
func (p *githubProvider) endpoint(credentials map[string]string) (string, error) {
	return joinURL(value(credentials, "base_url", "https://api.github.com"), "repos/"+url.PathEscape(credentials["owner"])+"/"+url.PathEscape(credentials["repo"]))
}
func githubHeaders(token string) map[string]string {
	return map[string]string{"Authorization": "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28"}
}

type gitlabProvider struct{ providerBase }

func (*gitlabProvider) ID() string   { return "gitlab" }
func (*gitlabProvider) Name() string { return "GitLab" }
func (p *gitlabProvider) Test(ctx context.Context) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "token", "project_id")
	if err != nil {
		return failed(p.ID(), err)
	}
	endpoint, err := p.endpoint(credentials)
	if err != nil {
		return failed(p.ID(), err)
	}
	if err := p.request(ctx, http.MethodGet, endpoint, map[string]string{"PRIVATE-TOKEN": credentials["token"]}, nil, nil); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), credentials["project_id"], 0), nil
}
func (p *gitlabProvider) Send(ctx context.Context, message Message) (Result, error) {
	credentials, err := p.credentials(ctx, p.ID(), "token", "project_id")
	if err != nil {
		return failed(p.ID(), err)
	}
	base, err := p.endpoint(credentials)
	if err != nil {
		return failed(p.ID(), err)
	}
	var response struct {
		IID int `json:"iid"`
	}
	if err := p.request(ctx, http.MethodPost, base+"/issues", map[string]string{"PRIVATE-TOKEN": credentials["token"]}, map[string]string{"title": message.Title, "description": message.Body}, &response); err != nil {
		return failed(p.ID(), err)
	}
	return result(p.ID(), fmt.Sprintf("%d", response.IID), 1), nil
}
func (p *gitlabProvider) endpoint(credentials map[string]string) (string, error) {
	return joinURL(value(credentials, "base_url", "https://gitlab.com"), "api/v4/projects/"+url.PathEscape(credentials["project_id"]))
}

func basicAuthorization(username, password string) string {
	request, _ := http.NewRequest(http.MethodGet, "https://example.invalid", nil)
	request.SetBasicAuth(username, password)
	return request.Header.Get("Authorization")
}
