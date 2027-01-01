#!/usr/bin/env bash
# Checks the deployed probe stack. Needs the deploy role's credentials and the selected stack.
set -euo pipefail
cd "$(dirname "$0")"
url=$(pulumi stack output url)
queue=$(pulumi stack output queueUrl)
site=$(pulumi stack output siteUrl)
bucket=$(pulumi stack output bucketUrl)

status=$(curl -s -o /dev/null -w '%{http_code}' "$url")
if [ "$status" != 403 ]; then
  echo "::error::An anonymous call got $status, expected 403"
  exit 1
fi
echo "Passed: the API refuses an anonymous call"

# New roles and database clusters can take a while to work everywhere.
for attempt in $(seq 1 12); do
  body=$(curl -s --aws-sigv4 "aws:amz:eu-north-1:execute-api" \
    --user "$AWS_ACCESS_KEY_ID:$AWS_SECRET_ACCESS_KEY" \
    -H "x-amz-security-token: $AWS_SESSION_TOKEN" "$url" || true)
  [ "$body" = '{"database":true,"parameter":true,"files":true}' ] && break
  if [ "$attempt" = 12 ]; then
    echo "::error::API Gateway, Lambda, the database, the parameter or the files failed: $body"
    exit 1
  fi
  sleep 10
done
echo "Passed: API Gateway, Lambda, the database, Parameter Store and the bucket for files"

printf probe | aws s3 cp --only-show-errors --content-type text/plain - "s3://$(pulumi stack output bucketName)/probe.txt"
echo "Passed: the deploy role uploads a file of the website"

status=$(curl -s -o /dev/null -w '%{http_code}' "$bucket")
if [ "$status" != 403 ]; then
  echo "::error::The website's bucket answered an anonymous call with $status, expected 403"
  exit 1
fi
echo "Passed: the website's bucket refuses an anonymous call"

for attempt in $(seq 1 18); do
  body=$(curl -s "$site" || true)
  [ "$body" = probe ] && break
  if [ "$attempt" = 18 ]; then
    echo "::error::CloudFront didn't answer with the file in 3 minutes"
    exit 1
  fi
  sleep 10
done
echo "Passed: CloudFront reads the private bucket"

for attempt in $(seq 1 18); do
  count=$(aws sqs get-queue-attributes --queue-url "$queue" \
    --attribute-names ApproximateNumberOfMessages \
    --query Attributes.ApproximateNumberOfMessages --output text)
  [ "$count" -gt 0 ] && break
  if [ "$attempt" = 18 ]; then
    echo "::error::The schedule sent nothing to the queue in 3 minutes"
    exit 1
  fi
  sleep 10
done
echo "Passed: the schedule and the queue"
