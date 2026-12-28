package providers

import (
	"context"
	"crypto/tls"
	"fmt"
	"net"
	"net/mail"
	"net/smtp"
	"strconv"
	"strings"
	"time"
)

type emailProvider struct{ source CredentialSource }

func (*emailProvider) ID() string   { return "email" }
func (*emailProvider) Name() string { return "Email" }

func (p *emailProvider) Test(ctx context.Context) (Result, error) {
	credentials, err := p.load(ctx)
	if err != nil {
		return failed(p.ID(), err)
	}
	client, connection, err := p.connect(ctx, credentials)
	if err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	defer connection.Close()
	defer client.Close()
	if err := authenticateSMTP(client, credentials); err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	if err := client.Quit(); err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	return result(p.ID(), "", 0), nil
}

func (p *emailProvider) Send(ctx context.Context, message Message) (Result, error) {
	credentials, err := p.load(ctx)
	if err != nil {
		return failed(p.ID(), err)
	}
	recipients := message.To
	if len(recipients) == 0 {
		recipients = splitRecipients(credentials["to"])
	}
	if len(recipients) == 0 {
		return failed(p.ID(), fmt.Errorf("email recipient is required"))
	}
	for _, recipient := range recipients {
		if _, err := mail.ParseAddress(recipient); err != nil {
			return failed(p.ID(), fmt.Errorf("invalid email recipient"))
		}
	}
	from := credentials["from"]
	if from == "" {
		from = credentials["username"]
	}
	if _, err := mail.ParseAddress(from); err != nil {
		return failed(p.ID(), fmt.Errorf("invalid email sender"))
	}
	client, connection, err := p.connect(ctx, credentials)
	if err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	defer connection.Close()
	defer client.Close()
	if err := authenticateSMTP(client, credentials); err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	if err := client.Mail(from); err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	for _, recipient := range recipients {
		if err := client.Rcpt(recipient); err != nil {
			return failed(p.ID(), redactSMTPError(err, credentials))
		}
	}
	writer, err := client.Data()
	if err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	subject := strings.ReplaceAll(strings.ReplaceAll(message.Title, "\r", ""), "\n", "")
	body := "From: " + from + "\r\nTo: " + strings.Join(recipients, ", ") + "\r\nSubject: " + subject + "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" + message.Body
	if _, err := writer.Write([]byte(body)); err != nil {
		writer.Close()
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	if err := writer.Close(); err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	if err := client.Quit(); err != nil {
		return failed(p.ID(), redactSMTPError(err, credentials))
	}
	return result(p.ID(), "", len(recipients)), nil
}

func (p *emailProvider) load(ctx context.Context) (map[string]string, error) {
	credentials, err := p.source.Credentials(ctx, p.ID())
	if err != nil {
		return nil, fmt.Errorf("email credentials are unavailable")
	}
	if strings.TrimSpace(credentials["host"]) == "" {
		return nil, fmt.Errorf("email credential %q is required", "host")
	}
	if strings.TrimSpace(credentials["username"]) == "" || strings.TrimSpace(credentials["password"]) == "" {
		return nil, fmt.Errorf("email username and password are required")
	}
	return credentials, nil
}

func (p *emailProvider) connect(ctx context.Context, credentials map[string]string) (*smtp.Client, net.Conn, error) {
	port, err := strconv.Atoi(value(credentials, "port", "587"))
	if err != nil || port < 1 || port > 65535 {
		return nil, nil, fmt.Errorf("invalid SMTP port")
	}
	host := strings.TrimSpace(credentials["host"])
	address := net.JoinHostPort(host, strconv.Itoa(port))
	dialer := net.Dialer{Timeout: requestTimeout}
	connection, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		return nil, nil, fmt.Errorf("SMTP connection failed")
	}
	_ = connection.SetDeadline(time.Now().Add(requestTimeout))
	client, err := smtp.NewClient(connection, host)
	if err != nil {
		connection.Close()
		return nil, nil, fmt.Errorf("SMTP handshake failed")
	}
	if ok, _ := client.Extension("STARTTLS"); ok {
		if err := client.StartTLS(&tls.Config{MinVersion: tls.VersionTLS12, ServerName: host}); err != nil {
			client.Close()
			connection.Close()
			return nil, nil, fmt.Errorf("SMTP TLS negotiation failed")
		}
	} else if value(credentials, "require_tls", "true") != "false" && !(strings.EqualFold(credentials["allow_insecure"], "true")) {
		client.Close()
		connection.Close()
		return nil, nil, fmt.Errorf("SMTP server does not support STARTTLS")
	}
	return client, connection, nil
}

func authenticateSMTP(client *smtp.Client, credentials map[string]string) error {
	auth := smtp.PlainAuth("", credentials["username"], credentials["password"], credentials["host"])
	if err := client.Auth(auth); err != nil {
		return fmt.Errorf("SMTP authentication failed")
	}
	return nil
}
func splitRecipients(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
func redactSMTPError(err error, credentials map[string]string) error {
	text := err.Error()
	for _, key := range []string{"username", "password"} {
		if credentials[key] != "" {
			text = strings.ReplaceAll(text, credentials[key], "[REDACTED]")
		}
	}
	return fmt.Errorf("%s", text)
}
