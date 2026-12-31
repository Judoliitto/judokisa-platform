# Setting up an AWS account for CI

[account.yaml](account.yaml) creates what CI needs before it can deploy: the trust in this repository's GitHub Actions, the deploy and preview roles, the limit on the roles CI may create, and the bucket and key for the Pulumi state. A person with admin access to the account runs it. CI can't change any of it, and agents don't get credentials for this step.

The KMS key costs about one dollar a month. The rest costs close to nothing.

## 1. GitHub

1. In **Settings → Environments**, create `staging` and `staging-preview`. In both, set **Deployment branches and tags** to **Selected branches and tags** and add only `main`.
2. In **Settings → Secrets and variables → Actions**, add the repository secret `AWS_STAGING_ACCOUNT_ID` with the 12-digit account number. It isn't a password, but as a secret it is masked in the public logs.

Do this before step 2. An environment without a branch rule would let any branch deploy.

## 2. AWS

Sign in with your own login, not the owner's:

```sh
aws login --region eu-north-1
```

Check that the account number is the staging account's:

```sh
aws sts get-caller-identity
```

Create the resources from an up-to-date `main`:

```sh
aws cloudformation deploy --region eu-north-1 --stack-name judokisa-bootstrap --template-file infra/bootstrap/account.yaml --capabilities CAPABILITY_NAMED_IAM
```

The same command applies later changes to the file. Sign out with `aws logout` when you are done, so that nothing else on your computer can use the admin session.

## 3. Test it

In **Actions → AWS probe → Run workflow**, run it on `main`. It deploys a small test stack, checks it and deletes it:

| Job | Shows that |
|---|---|
| Deploy and check | CI can sign in without stored keys and deploy with Pulumi and the S3 state. API Gateway, Lambda, Aurora DSQL, Parameter Store, S3, EventBridge Scheduler and SQS work together, and CloudFront reads a private bucket. A budget can be made. A second deploy of the same stack at the same time is refused. The deploy role can't change its own role or the state bucket, create a role without the boundary, use the files that users upload or work in another region |
| Preview role | A preview works against the S3 state without the right to change resources, overwrite the state or read files or values from Parameter Store. It can read the secret values that Pulumi keeps in the state. A change that breaks a policy is stopped |
| No environment, no access | A job outside the `staging` environment can't sign in |
| Delete the test stack | Nothing is left behind |

If a job reports "Allowed, but must be refused", the refused action went through and may have left a role, a queue or a bucket with `judokisa-` and `probe-` in its name. Delete it by hand.

If the last job fails, the test resources stay. Run the failed job again. All of them have `probe-` and the number of the run in their names, except the database cluster and the CloudFront distribution, which have it in their `Name` tag.
