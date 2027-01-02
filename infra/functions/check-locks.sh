#!/usr/bin/env bash
# Checks that the database of the selected stack is locked against deletion, and that Pulumi obeys
# locks. Pulumi stops at the first locked resource that it meets, which needn't be the database, so
# the database's own lock is read from the state. The logs are public: nothing of the state is shown.
# Usage, in infra/: functions/check-locks.sh [pulumi options]
set -euo pipefail
locked='[.deployment.resources[] | select(.type == "aws:dsql/cluster:Cluster" and (.delete | not)) | .protect] == [true]'
if ! state=$(pulumi stack export "$@" 2>/dev/null); then
  echo "::error::Couldn't read the stack's state, so the database's lock wasn't checked"
  exit 1
fi
if jq -e "$locked" >/dev/null <<<"$state"; then
  echo "Passed: the database is locked"
else
  echo "::error::The database isn't locked against deletion"
  exit 1
fi
# Pulumi breaks its message over two lines, and this is how the second one begins.
"$(dirname "$0")/../probe/expect-failure.sh" "deleting the stack" 'because it is protected' \
  pulumi destroy --preview-only --non-interactive --suppress-outputs "$@"
