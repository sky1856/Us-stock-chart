#!/usr/bin/env bash
# 길드 PR이 medieval-guild/ 밖 파일을 1개라도 건드리면 실패.
set -euo pipefail
base="${1:-origin/main}"
outside=$(git diff --name-only "$base"...HEAD | grep -v '^medieval-guild/' || true)
if [ -n "$outside" ]; then
  echo "❌ 격리 위반 — medieval-guild/ 밖 변경:"
  echo "$outside"
  exit 1
fi
echo "✅ 격리 OK — 모든 변경이 medieval-guild/ 안"
