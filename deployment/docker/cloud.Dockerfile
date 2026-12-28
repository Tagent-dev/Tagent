# ===== Stage 1: Build =====
FROM golang:1.26-alpine AS builder

RUN apk add --no-cache git ca-certificates

WORKDIR /build
COPY backend/services/cloud/ ./services/cloud/

WORKDIR /build/services/cloud
RUN go mod download && \
    CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /tagent-cloud ./cmd/server

# ===== Stage 2: Production (distroless) =====
FROM gcr.io/distroless/static-debian12:nonroot

LABEL org.opencontainers.image.title="Tagent Cloud" \
    org.opencontainers.image.description="Tagent cloud account connector (AWS CloudFormation via assumed IAM role)" \
    org.opencontainers.image.source="https://github.com/Tagent-dev/Tagent" \
    org.opencontainers.image.licenses="Apache-2.0"

COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=builder /tagent-cloud /tagent-cloud

USER nonroot:nonroot
EXPOSE 8087
ENTRYPOINT ["/tagent-cloud"]
