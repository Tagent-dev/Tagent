package awsconn

import (
	"net/url"
	"regexp"
)

// s3TemplateRe accepts only HTTPS S3 URLs. CloudFormation quick-create links
// require the template to be stored in S3, and limiting the host stops the link
// from pointing at an arbitrary site.
var s3TemplateRe = regexp.MustCompile(`^https://([a-z0-9.-]+\.)?s3([.-][a-z0-9-]+)?\.amazonaws\.com(\.cn)?/[A-Za-z0-9._/+-]+\.(ya?ml|json)$`)

// ValidTemplateURL reports whether u can be used in a quick-create link.
func ValidTemplateURL(u string) bool { return s3TemplateRe.MatchString(u) }

// QuickCreateURL builds a CloudFormation console link that opens the review
// page with the connector template, stack name and parameters filled in. The
// user signs in to their own AWS account, reviews the IAM role and clicks
// Create. It returns "" when no valid template URL is configured.
func QuickCreateURL(templateURL, region, principalARN, externalID string) string {
	if !ValidTemplateURL(templateURL) || !regionRe.MatchString(region) || !extIDRe.MatchString(externalID) {
		return ""
	}
	q := url.Values{}
	q.Set("templateURL", templateURL)
	q.Set("stackName", "tagent-connector")
	q.Set("param_TagentPrincipalArn", principalARN)
	q.Set("param_ExternalId", externalID)
	return "https://" + region + ".console.aws.amazon.com/cloudformation/home?region=" + region +
		"#/stacks/create/review?" + q.Encode()
}
