#!/usr/bin/env bash
# Starts the function database-reset of a stack once, and fails unless it answers ok. Needs the
# deploy role's credentials. The logs are public: the function answers only with counts or a code.
# Usage: reset.sh <stack>
set -euo pipefail
stack=$1
answer=$(mktemp)
trap 'rm -f "$answer"' EXIT

# Once: a second run at the same time would delete what the first one loads.
if ! AWS_MAX_ATTEMPTS=1 aws lambda invoke --function-name "judokisa-$stack-database-reset" \
  --cli-read-timeout 660 "$answer" >/dev/null 2>&1; then
  echo "::error::The function couldn't be started, or didn't answer"
  exit 1
fi
if ! jq -e '.ok == true' "$answer" >/dev/null 2>&1; then
  code=$(jq -r '.code // "none"' "$answer" 2>/dev/null | tr -cd 'A-Za-z0-9_' | cut -c1-60 || true)
  echo "::error::The reset failed. Code: ${code:-none}"
  exit 1
fi
jq -r '"Emptied \(.tables | numbers) tables: deleted \(.deleted | numbers) rows, loaded \(.loaded | numbers), and results of \(.resultClasses | numbers) classes"' "$answer"
