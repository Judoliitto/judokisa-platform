#!/usr/bin/env bash
# Opens the deployed site through CloudFront as a visitor does. The logs are public: they show the
# address, which is public too, status codes and headers, never an answer.
# Usage: call-site.sh <address>
set -euo pipefail
site=${1%/}
body=$(mktemp)
head=$(mktemp)
trap 'rm -f "$body" "$head"' EXIT

# get <path> [curl options]: fills $status, $body and $head.
get() {
  status=$(curl -s --compressed --max-time 30 -o "$body" -D "$head" -w '%{http_code}' "$site$1" "${@:2}" || true)
}
has() { grep -qi -- "$1" "$head"; }
shows() { grep -q -- "$1" "$body"; }
fail() {
  echo "::error::Failed: $1. Status $status, $(grep -i '^x-cache:' "$head" | tr -d '\r' || echo 'no x-cache')"
  exit 1
}

# expect <what it shows> <status> <test> <path> [curl options]
expect() {
  local attempt
  # A new address or right can take a while to work everywhere.
  for attempt in $(seq 1 10); do
    get "${@:4}"
    if [ "$status" = "$2" ] && eval "$3"; then
      echo "Passed: $1"
      return
    fi
    [ "$attempt" = 10 ] || sleep "${RETRY_SECONDS:-10}"
  done
  fail "$1"
}

echo "The site is at $site"
expect "the calendar in Finnish, with rows from the database" 200 'shows "<html lang=\"fi\"" && shows "/kilpailut/"' "/?menneet=1"
# The quote ends the name: a preloaded .json file would also match "/assets/….js".
file=$(grep -o '/assets/[^"]*\.js"' "$body" | head -1 | tr -d '"')
texts=$(grep -o '/assets/[^"]*\.json"' "$body" | head -1 | tr -d '"')
expect "the calendar in English" 200 'shows "<html lang=\"en\"" && shows "/en/kilpailut/"' "/en?menneet=1"
expect "search engines are asked to stay away" 200 'has "^x-robots-tag: noindex"' /
expect "a static file from the private bucket, kept for a year" 200 'has "^cache-control:.*immutable"' "$file"
expect "the texts that the page preloads" 200 'has "^cache-control:.*immutable"' "$texts"
expect "a posted search without JavaScript" 200 true /haku -H "Origin: $site" --data "q=judo"
expect "/api-docs is a page of the site" 200 'shows "<html"' /api-docs
expect "an unknown page is refused by the site itself" 404 'shows "<html"' /not-there
expect "an unknown address under /api/ is refused by the API itself" 404 'has "^content-type: application/problem+json"' /api/not-there

# The same address each time, so that only the key, the session or the cookie differs.
list="/api/v1/competitions?limit=2"
RETRY_SECONDS=1 expect "a visitor's list comes from the shared cache" 200 'has "^x-cache: Hit"' "$list"
# Only the API can answer 401, so it also shows that the header reaches the API.
for try in "401 Judokisa-App-Key: not-a-key" "401 Authorization: Bearer not-a-token" "200 Cookie: session=not-a-session"; do
  header=${try#* }
  shown="a request with ${header%%:*} goes to the API, not to the shared cache"
  for attempt in 1 2; do
    get "$list" -H "$header"
    if [ "$status" != "${try%% *}" ] || has "^x-cache: \(Hit\|RefreshHit\)"; then fail "$shown"; fi
  done
  echo "Passed: $shown"
done
