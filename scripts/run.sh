#!/bin/bash
# Start the Tagent Go services and the web UI locally (no Kubernetes needed for the
# gateway itself). Dependencies (Postgres, Redis, Kafka, Ollama) come from
# docker-compose.dev.yml:  docker compose -f docker-compose.dev.yml up -d
#
# Usage: scripts/run.sh          start everything, Ctrl+C stops it all
#        SKIP_WEB=1 scripts/run.sh   backend only
#
# Ports: gateway 8080, discovery 8081, monitoring 8082, remediation 8084,
#        notification 8085, web 3000. Override any with PORT_<SERVICE>.

set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p bin .run-logs

pids=()
cleanup() { echo ""; echo "Stopping..."; for p in "${pids[@]}"; do kill "$p" 2>/dev/null; done; wait 2>/dev/null; }
trap cleanup EXIT INT TERM

start() {
  local name="$1" dir="$2" port="$3"; shift 3
  echo "Building $name..."
  (cd "$dir" && go build -o "$ROOT/bin/tagent-$name" ./cmd/server) || { echo "build failed: $name"; exit 1; }
  echo "Starting $name on :$port"
  env PORT="$port" "$@" "$ROOT/bin/tagent-$name" >"$ROOT/.run-logs/$name.log" 2>&1 &
  pids+=("$!")
}

GW="${PORT_GATEWAY:-8080}"; DISC="${PORT_DISCOVERY:-8081}"; MON="${PORT_MONITORING:-8082}"
REM="${PORT_REMEDIATION:-8084}"; NOTIF="${PORT_NOTIFICATION:-8085}"

start discovery    backend/services/discovery    "$DISC"
start monitoring   backend/services/monitoring   "$MON"  PROMETHEUS_URL="${PROMETHEUS_URL:-http://localhost:9090}"
start remediation  backend/services/remediation  "$REM"
start notification backend/services/notification "$NOTIF"
start api-gateway  backend/services/api-gateway  "$GW" \
  DISCOVERY_URL="http://localhost:$DISC" MONITORING_URL="http://localhost:$MON" \
  REMEDIATION_URL="http://localhost:$REM" NOTIFICATION_URL="http://localhost:$NOTIF"

if [ -z "${SKIP_WEB:-}" ]; then
  echo "Starting web on :3000"
  (cd frontend/web && API_GATEWAY_URL="http://localhost:$GW" npm run dev >"$ROOT/.run-logs/web.log" 2>&1) &
  pids+=("$!")
fi

echo ""
echo "Running. Logs are in .run-logs/. Press Ctrl+C to stop."
wait
