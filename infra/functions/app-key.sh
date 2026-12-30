#!/usr/bin/env bash
# Runs `pnpm app-key` on the database of an environment, as the database's admin. For a person who
# has admin access to the account and has signed in with `aws login` (bootstrap/README.md).
# Usage: app-key.sh <stack> make <label> <last day> | list | revoke <key ID>
set -euo pipefail
stack=$1
shift
export AWS_REGION=eu-north-1
if ! host=$(aws lambda get-function-configuration --function-name "judokisa-$stack-api" \
  --query Environment.Variables.DSQL_HOST --output text); then
  echo "✗ Sign in first: aws login --region $AWS_REGION" >&2
  exit 1
fi
credentials=$(aws configure export-credentials --format env)
eval "$credentials"
cd "$(dirname "$0")/../.."
# Set here, these win over .env.local.
JUDOKISA_ENV=$stack JUDOKISA_CLOCK='' DATABASE_URL='' \
  DSQL_HOST=$host DSQL_USER=admin DSQL_SCHEMA=judokisa \
  pnpm --silent app-key "$@"
