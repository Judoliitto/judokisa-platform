#!/usr/bin/env bash
# Runs a command that AWS must refuse for lack of permission. Any other result is a failure:
# success means the guardrail is missing, and another error means the test proves nothing.
# Usage: expect-denied.sh "<what is tested>" <command...>
set -uo pipefail
what=$1
shift
if output=$("$@" 2>&1 >/dev/null); then
  echo "::error::Allowed, but must be refused: $what"
  exit 1
fi
if grep -qE 'AccessDenied|not authorized to perform' <<<"$output"; then
  echo "Refused as expected: $what"
else
  echo "::error::Failed for another reason than permissions: $what"
  grep -oE '\([A-Za-z.]+\)' <<<"$output" | head -1
  exit 1
fi
