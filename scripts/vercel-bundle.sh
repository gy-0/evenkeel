#!/usr/bin/env bash
# Build a self-contained directory that Vercel can deploy as a FastAPI app:
# app.py (entrypoint), evenkeel/ (backend), public/ (built frontend, served by the CDN).
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$root/.vercel-bundle}"
(cd "$root/frontend" && npm run build >/dev/null)
rm -rf "$out" && mkdir -p "$out"
cp -r "$root/backend/evenkeel" "$out/evenkeel"
find "$out/evenkeel" -name __pycache__ -prune -exec rm -rf {} +
cp -r "$root/frontend/dist" "$out/public"
printf 'fastapi>=0.110\nanthropic>=0.40\nhttpx>=0.27\ncryptography>=42\n' > "$out/requirements.txt"
printf 'from evenkeel.app import app  # noqa: F401\n' > "$out/app.py"
echo "$out"
