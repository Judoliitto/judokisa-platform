#!/usr/bin/env bash
# Makes staging's key for mock sign-in, unless it exists. The key goes straight to Parameter Store,
# encrypted: never into the repository, the Pulumi state, an argument or the log.
# Usage: mock-sign-in-key.sh <stack>
set -euo pipefail
if [ "$1" != staging ]; then
  echo "::error::Only staging has mock sign-in (BR-DEV-005)"
  exit 1
fi
name="/judokisa/$1/mock-sign-in-key"

# Without --with-decryption the answer has no usable value, and it is thrown away.
if problem=$(aws ssm get-parameter --name "$name" 2>&1 >/dev/null); then
  echo "The key for mock sign-in exists"
  exit
fi
if [[ "$problem" != *ParameterNotFound* ]]; then
  echo "::error::Can't tell whether the key for mock sign-in exists"
  exit 1
fi
# Without --overwrite, AWS refuses to replace a key that exists after all.
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null |
  aws ssm put-parameter --name "$name" --type SecureString --value file:///dev/stdin \
    --description "Signs the tokens of mock sign-in" >/dev/null
echo "Made the key for mock sign-in"
