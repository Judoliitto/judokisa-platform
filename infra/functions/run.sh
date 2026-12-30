#!/usr/bin/env bash
# Starts the database functions of a stack, and fails unless both answer ok. Needs the deploy
# role's credentials. The logs are public: the functions answer only with yes or no and a code.
# Usage: run.sh <stack>
set -euo pipefail
stack=$1
answer=$(mktemp)
trap 'rm -f "$answer"' EXIT

for name in database-setup database-check; do
  # A new IAM role, or a new right, can take a while to work everywhere.
  for attempt in $(seq 1 10); do
    if aws lambda invoke --function-name "judokisa-$stack-$name" --cli-read-timeout 150 \
      "$answer" >/dev/null 2>&1 && jq -e '.ok == true' "$answer" >/dev/null 2>&1; then
      echo "Passed: $name"
      break
    fi
    code=$(jq -r '.code // "none"' "$answer" 2>/dev/null | tr -cd 'A-Za-z0-9_' | cut -c1-40 || true)
    if [ "$attempt" = 10 ]; then
      echo "::error::$name failed. Code: ${code:-none}"
      exit 1
    fi
    echo "$name isn't ready yet (code: ${code:-none})"
    sleep 10
  done
done
