#!/usr/bin/env bash
# Production start: build the frontend, then serve API + static files with uvicorn.
set -euo pipefail
cd "$(dirname "$0")"
PORT="${PORT:-8000}"
(cd frontend && npm ci --silent && npm run build)
cd backend && exec python3 -m uvicorn plainsight.app:app --host 0.0.0.0 --port "$PORT" --workers 2
