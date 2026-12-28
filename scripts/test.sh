#!/bin/bash
# Run every test suite in the repo: Go services, CLI, AI engine (Python), frontend.
# Usage: scripts/test.sh            run everything
#        SKIP_FRONTEND=1 scripts/test.sh   skip the frontend

set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

failed=()

run() {
  local name="$1"; shift
  echo ""
  echo "=== $name ==="
  if "$@"; then echo "--- $name: ok"; else echo "--- $name: FAILED"; failed+=("$name"); fi
}

for dir in backend/services/*/ backend/shared/pkg/*/ cli; do
  [ -f "$dir/go.mod" ] || continue
  run "go test $dir" bash -c "cd '$dir' && go vet ./... && go test ./..."
done

if [ -d backend/services/ai-engine/tests ] && command -v python >/dev/null 2>&1; then
  run "ai-engine (pytest)" bash -c "cd backend/services/ai-engine && python -m pytest -q"
else
  echo ""
  echo "=== ai-engine: skipped (no tests/ folder or python not found) ==="
fi

if [ -z "${SKIP_FRONTEND:-}" ] && [ -f frontend/web/package.json ]; then
  run "frontend type-check" bash -c "cd frontend/web && npm run type-check"
  run "frontend lint" bash -c "cd frontend/web && npx next lint --dir src"
  run "frontend unit tests" bash -c "cd frontend/web && npm test --silent"
fi

echo ""
if [ ${#failed[@]} -gt 0 ]; then
  echo "FAILED: ${failed[*]}"
  exit 1
fi
echo "All test suites passed."
