#!/usr/bin/env bash
# The probe's function writes or deletes a file in the bucket for uploads, which CI has no right to.
# Usage: kept-file.sh keep|delete
set -euo pipefail
answer=$(mktemp)
trap 'rm -f "$answer"' EXIT
aws lambda invoke --function-name "judokisa-$STACK-api" --cli-binary-format raw-in-base64-out \
  --payload "{\"file\":\"$1\"}" "$answer" >/dev/null
if ! jq -e --arg done "$1" '.file == $done' "$answer" >/dev/null; then
  echo "::error::The function couldn't $1 the file"
  exit 1
fi
