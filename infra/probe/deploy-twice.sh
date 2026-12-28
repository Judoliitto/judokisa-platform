#!/usr/bin/env bash
# Deploys the stack, and tries to deploy it a second time while the first deploy runs. The state's
# lock must refuse the second one. The first always runs to its end, so that it can be deleted.
set -uo pipefail
deploy=(pulumi up --yes --skip-preview --non-interactive --suppress-outputs)
log=$(mktemp)
"${deploy[@]}" >"$log" 2>&1 &
first=$!
until grep -q "^Updating" "$log" || ! kill -0 "$first" 2>/dev/null; do sleep 0.5; done
./expect-failure.sh "a second deploy at the same time" "the stack is currently locked by" "${deploy[@]}"
second=$?
wait "$first"
result=$?
cat "$log"
[ "$result" = 0 ] && [ "$second" = 0 ]
