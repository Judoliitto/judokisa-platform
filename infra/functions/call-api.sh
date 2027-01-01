#!/usr/bin/env bash
# Calls the deployed API as anybody on the internet can. The logs are public: they show the address,
# which is public too, and status codes, never an answer.
# Usage: call-api.sh <address>
set -euo pipefail
address=${1%/}
answer=$(mktemp)
trap 'rm -f "$answer"' EXIT

# expect <status> <jq test of the answer> <path> <what it shows>
expect() {
  local status=none attempt
  # A new address or right can take a while to work everywhere.
  for attempt in $(seq 1 10); do
    status=$(curl -s --max-time 30 -o "$answer" -w '%{http_code}' "$address$3" || true)
    if [ "$status" = "$1" ] && jq -e "$2" "$answer" >/dev/null 2>&1; then
      echo "Passed: $4"
      return
    fi
    [ "$attempt" = 10 ] || sleep "${RETRY_SECONDS:-10}"
  done
  echo "::error::Failed: $4. Status $status, expected $1"
  exit 1
}

echo "The API is at $address/api/v1"
expect 200 '.openapi | startswith("3.")' /api/v1/openapi.json "the API answers with its description"
# The past list: the sample competitions all end in time, so the upcoming list runs out.
expect 200 '.items | length == 1' '/api/v1/competitions?when=past&limit=1' "the API answers with rows from the database"
# Turun Syysjudo 2026, whose results come with the sample data.
expect 200 '.classes | length > 0' /api/v1/competitions/0193a5c0-0000-7000-8000-000000000217/results "the API answers with a competition's results"
expect 401 '.code == "unauthenticated"' /api/v1/me "a request that needs sign-in is refused"
expect 404 '.code == "not_found"' /not-there "an unknown address is refused by the API itself"
