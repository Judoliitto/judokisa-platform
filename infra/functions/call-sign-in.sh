#!/usr/bin/env bash
# Signs in through the deployed site as a sample person with mock sign-in, and out again. The logs
# are public: they show status codes, never a token, a name or an answer.
# Usage: call-sign-in.sh <address of the site>
set -euo pipefail
api="${1%/}/api/v1"
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
body="$folder/body"
cookies="$folder/cookies"
bearer="$folder/bearer"

fail() {
  echo "::error::Failed: $1. Status ${status:-none}"
  exit 1
}
# call <method> <path> [curl options]: fills $status and $body.
call() {
  status=$(curl -s --max-time 30 -o "$body" -w '%{http_code}' -X "$1" "$api$2" "${@:3}" || true)
}
# with <path>: a GET with the token in $bearer. In a file, so that no process list shows it.
with() { call GET "$1" -H "@$bearer"; }
keep() { jq -er '"Authorization: Bearer " + .accessToken' "$body" >"$bearer" || fail "$1"; }

# A new right to read the key can take a while to work.
for attempt in $(seq 1 10); do
  call GET /auth/local/personas
  if [ "$status" = 200 ]; then break; fi
  [ "$attempt" = 10 ] || sleep "${RETRY_SECONDS:-10}"
done
account=$(jq -er '.items[0].id' "$body" 2>/dev/null) || fail "the sample people are listed"
echo "Passed: the sample people are listed"

call POST /auth/local -c "$cookies" -H "content-type: application/json" --data "{\"accountId\":\"$account\"}"
[ "$status" = 200 ] || fail "a sample person signs in"
keep "a sample person signs in"
echo "Passed: a sample person signs in"

# At the same time, so that Lambda starts more than one instance. They must share the key.
codes=$(seq 1 6 | xargs -P 6 -I{} curl -s --max-time 30 -o /dev/null -w '%{http_code}\n' -H "@$bearer" "$api/me" | sort -u || true)
[ "$codes" = 200 ] || { status=$(echo $codes); fail "every instance of the API accepts the token"; }
with /me
jq -e --arg id "$account" '.accountId == $id' "$body" >/dev/null || fail "the token belongs to the person who signed in"
echo "Passed: every instance of the API accepts the token"

call POST /auth/refresh -b "$cookies"
[ "$status" = 200 ] || fail "the session cookie works through CloudFront"
keep "the session cookie works through CloudFront"
echo "Passed: the session cookie works through CloudFront"

# The same token with another key's signature.
key="$folder/key"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$key" 2>/dev/null
signed=$(sed 's/^Authorization: Bearer //' "$bearer" | cut -d. -f1,2)
signature=$(printf %s "$signed" | openssl dgst -sha256 -sign "$key" -binary | openssl base64 -A | tr '+/' '-_' | tr -d =)
cp "$bearer" "$folder/right"
echo "Authorization: Bearer $signed.$signature" >"$bearer"
with /me
[ "$status" = 401 ] || fail "a token signed with another key is refused"
echo "Passed: a token signed with another key is refused"
cp "$folder/right" "$bearer"

call POST /auth/sign-out -b "$cookies"
[ "$status" = 204 ] || fail "signing out ends the session"
with /me
[ "$status" = 401 ] || fail "signing out ends the session"
echo "Passed: signing out ends the session"
