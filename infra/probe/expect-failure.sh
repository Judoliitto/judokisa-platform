#!/usr/bin/env bash
# Runs a command that must fail with a known message. Success means the guard is missing, and
# another error means the test proves nothing. The logs are public, so only the message is shown.
# Usage: expect-failure.sh "<what is tested>" "<text in the message>" <command...>
set -uo pipefail
what=$1
expected=$2
shift 2
if output=$("$@" 2>&1); then
  echo "::error::Allowed, but must be stopped: $what"
  exit 1
fi
if grep -qF "$expected" <<<"$output"; then
  echo "Stopped as expected: $what"
  grep -F "$expected" <<<"$output" | head -1
else
  echo "::error::Failed for another reason: $what"
  exit 1
fi
