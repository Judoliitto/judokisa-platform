#!/usr/bin/env bash
# Checks that the database of the selected stack is locked against deletion, and that Pulumi obeys
# locks. Pulumi stops at the first locked resource that it meets, which needn't be the database, so
# the database's own lock is read from the state. The logs are public: nothing of the state is shown.
# Usage, in infra/: functions/check-locks.sh [pulumi options]
set -euo pipefail
locked='[.deployment.resources[] | select(.type == "aws:dsql/cluster:Cluster" and (.delete | not)) | .protect] == [true]'
if pulumi stack export "$@" | jq -e "$locked" >/dev/null; then
  echo "Passed: the database is locked"
else
  echo "::error::The database isn't locked against deletion"
  exit 1
fi
"$(dirname "$0")/../probe/expect-failure.sh" "deleting the stack" '" cannot be deleted' \
  pulumi destroy --preview-only --non-interactive --suppress-outputs "$@"
