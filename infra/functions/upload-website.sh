#!/usr/bin/env bash
# Uploads the built website's static files. Nothing is deleted: a page that is open in a browser
# still needs the files of its own version. The names in assets/ change with their contents.
# Usage: upload-website.sh <stack> [--before-deploy]
set -euo pipefail
cd "$(dirname "$0")/.."
files=../apps/web/build/client
bucket=$(pulumi stack output --stack "$1" --json | jq -r '.websiteBucket // empty')
if [ -z "$bucket" ]; then
  if [ "${2:-}" = --before-deploy ]; then
    echo "No bucket yet: the files are uploaded after this deploy"
    exit
  fi
  echo "::error::The stack has no bucket for the website"
  exit 1
fi
aws s3 sync "$files/assets" "s3://$bucket/assets" --size-only --only-show-errors \
  --cache-control "public, max-age=31536000, immutable"
aws s3 cp "$files" "s3://$bucket" --recursive --exclude "assets/*" --only-show-errors \
  --cache-control "public, max-age=3600"
echo "Uploaded the website's static files"
