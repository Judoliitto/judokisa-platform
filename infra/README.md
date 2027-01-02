# Judokisa infrastructure

The AWS infrastructure in code: Pulumi in TypeScript, deployed only by CI. The reasons are in [ADR-0008](../specs/adr/0008-infrastructure-as-code-and-ci-cd.md), and what comes next is in the [delivery plan](../specs/delivery-plan.md).

| Where | What |
|---|---|
| `src/` | The resources of each environment |
| `functions/` | Functions that a deploy starts |
| `policy/` | Rules that every preview and deploy must pass |
| `test/` | Offline tests of the resources and the rules |
| [`bootstrap/`](bootstrap/README.md) | The setup of an AWS account. A person runs it, not CI |
| `probe/`, `dsql-trial/` | Throwaway stacks for trying out AWS |

## Checking a change

Run at the repository root, after `pnpm install --frozen-lockfile`:

```sh
pnpm infra:check
```

It checks types and lint, builds the stack of each environment with Pulumi mocks and runs every [policy](#the-policies) on it. It needs no AWS credentials, Pulumi CLI or running app. It doesn't compare the code with AWS: the first comparison is the Preview job after the merge.

## The policies

A broken rule stops the check, the preview and the deploy, and the message names the resource. The list is in [policies.ts](policy/policies.ts).

| Rule | What it requires |
|---|---|
| `log-retention` | Logs are kept for at most 30 days |
| `lambda-names-log-group`, `lambda-log-group-declared` | Each function names a log group of the same stack. AWS makes a missing one, and it never expires |
| `lambda-outside-vpc` | No function is in a VPC |
| `protected-database` | [Both locks](#the-database) are on |
| `eu-region` | Every AWS resource is in a region of an EU country. London and Zurich aren't |
| `private-buckets` | Every S3 bucket has a public access block with all four settings on. This holds for the website too: CloudFront reads a private bucket through origin access control |
| `limited-permissions` | IAM permissions name their actions and resources, and policies made by AWS aren't used |

**What they can't see:**
- A value that AWS gives only during the deploy, such as the address of a new database inside an IAM policy. The preview then shows `can't run policy` as advice. The rules for one resource check it in the deploy, before the resource is made. `lambda-log-group-declared` and `private-buckets` look at the whole stack, so in a deploy they run only at the end.
- `eu-region`: copies to another region that are set inside a resource, such as a backup rule or a replica.
- `limited-permissions`: a whole service (`s3:*`), the contents of a policy that isn't in the stack, and policies on resources, such as a bucket or a key.
- Anything made outside Pulumi: [bootstrap](bootstrap/README.md) and manual changes.

## What runs on staging

The whole site at one public address, the API behind it, its database with the sample data, and the functions that prepare, check and reset the database. An email tells when the costs grow, and another when the site is down.

```mermaid
flowchart LR
  internet([Internet])
  deploy([Deploy])
  weekly([Reset staging,<br/>weekly or by hand])
  cdn[CloudFront<br/>the site's address, shared cache]
  subgraph aws["AWS staging account, eu-north-1"]
    files[(Static files<br/>S3)]
    webgateway[API Gateway web<br/>request limit]
    web[web<br/>Lambda]
    gateway[API Gateway api<br/>public address, request limit]
    api[api<br/>Lambda]
    setup[database-setup<br/>Lambda]
    check[database-check<br/>Lambda]
    reset[database-reset<br/>Lambda]
    db[(Database<br/>Aurora DSQL)]
    key[(Sign-in key<br/>Parameter Store)]
    logs[(Logs<br/>CloudWatch)]
    cost[Cost alert<br/>AWS Budgets]
    sitecheck[site-check<br/>Lambda, every minute]
    alarm[Alarm and email list<br/>CloudWatch, SNS]
  end
  admin([Federation IT])
  internet -- HTTPS --> cdn
  internet -- apps --> gateway
  cdn -- /assets/ --> files
  cdn -- /api/ --> gateway
  cdn -- pages --> webgateway
  webgateway -- starts --> web
  web -- reads through --> gateway
  web -- writes --> logs
  deploy -- uploads --> files
  deploy -- makes once --> key
  gateway -- starts --> api
  api -- as judokisa_api --> db
  api -- reads --> key
  api -- writes --> logs
  deploy -- starts --> setup
  deploy -- starts --> check
  setup -- as admin: tables,<br/>rights, sample data --> db
  check -- as judokisa_api --> db
  weekly -- starts --> reset
  reset -- as admin: empties,<br/>sample data --> db
  setup -- writes --> logs
  check -- writes --> logs
  reset -- writes --> logs
  cost -- email --> admin
  sitecheck -- calendar, health --> cdn
  sitecheck -- failed runs --> alarm
  alarm -- email --> admin
```

| Resource | What it is for | Who can use it | Code |
|---|---|---|---|
| CloudFront | [The site's address](#the-website). Sends each request to the pages, the API or the static files, and keeps the answers that allow it | Anybody on the internet | [website.ts](src/website.ts), [viewer-request.js](src/viewer-request.js) |
| Static files | The website's scripts, styles, fonts and pictures, in the private bucket `judokisa-web-staging-…` | CloudFront reads them. The deploy role writes them | [website.ts](src/website.ts) |
| `web` | Makes the pages. Its IAM role, `judokisa-app-staging-web`, may only write logs: it reads through the API, like any visitor | API Gateway, through an address of its own with the same limit as the API's. The deploy role | [website.ts](src/website.ts) |
| API Gateway | The API's public address. Passes every request to `api`, at most 20 a second and 40 at once for all callers together | Anybody on the internet | [api.ts](src/api.ts) |
| `api` | [The API](#the-api). Uses the IAM role `judokisa-app-staging-api`, which may connect to the database only as `judokisa_api` (`dsql:DbConnect`) and read the sign-in key (`ssm:GetParameter`) | Only API Gateway, and the deploy role | [api.ts](src/api.ts) |
| Sign-in key | Signs the tokens of [mock sign-in](#mock-sign-in). The encrypted parameter `/judokisa/staging/mock-sign-in-key`. Not in the Pulumi state | The IAM role of `api`. The deploy role makes it | [mock-sign-in-key.sh](functions/mock-sign-in-key.sh), [mock-sign-in.ts](src/mock-sign-in.ts) |
| Database | [The database](#the-database). Has the sample data | The IAM roles of the functions, with two database roles | [database.ts](src/database.ts) |
| `database-setup` | Runs the [migrations](#migrations-and-sample-data), makes the API's database role, corrects its rights and loads the sample data. Its IAM role, `judokisa-app-staging-database-setup`, may connect as `admin` (`dsql:DbConnectAdmin`) | The deploy role, which starts it inside the deploy | [database-functions.ts](src/database-functions.ts) |
| `database-check` | Shows that the API's role can connect, and can't make tables. It uses the IAM role of `api` | The deploy role | [database-functions.ts](src/database-functions.ts) |
| `database-reset` | [Empties the database](#resetting-the-database) and loads the sample data again. Exists only on staging. It uses the IAM role of `database-setup` | The deploy role | [database-functions.ts](src/database-functions.ts) |
| Logs | Three log groups, kept for 30 days: `/judokisa/staging/api` (`api-logs` in the code), `/judokisa/staging/database` (`database-logs`) and `/judokisa/staging/web` (`web-logs`). CloudFront keeps no log of visits | `api` and `database-check` write to the first, with the API's role, `database-setup` and `database-reset` to the second and `web` to the third. People with access to the account read them | [logging.ts](src/logging.ts) |
| Cost alert | [Sends an email](#the-cost-alert) when the account's costs grow | Nobody calls it. AWS Budgets follows the bill of the whole account | [cost-alert.ts](src/cost-alert.ts) |
| Site check | [Calls the site](#the-sites-check) every minute, and sends an email when it is down | EventBridge Scheduler starts it. It can only write its log | [site-check.ts](src/site-check.ts) |

**Not built yet:** sign-in with Cognito, email and nightly jobs ([slices 0b to 0d](../specs/delivery-plan.md#slice-0b--cloud-foundation)).

### How a change gets there

```mermaid
flowchart TB
  main([Merge to main])
  person([Person with<br/>admin access])
  subgraph github["GitHub Actions: Deploy staging"]
    gate[Ready to deploy?]
    preview[Preview]
    deploy[Deploy]
  end
  subgraph aws["AWS staging account"]
    previewrole[Preview role<br/>reads settings]
    deployrole[Deploy role<br/>limited rights]
    state[(Pulumi state<br/>S3, encrypted)]
    resources[Resources above]
  end
  main --> gate --> preview --> deploy
  preview -- signs in as --> previewrole
  deploy -- signs in as --> deployrole
  previewrole -- compares with --> state
  deployrole -- updates --> state
  deployrole -- changes --> resources
  person -. sets up roles and state .-> aws
```

- **Only a job in a protected GitHub environment can sign in,** and the environments accept only `main`. There are no stored keys, and a pull request can't get any ([account.yaml](bootstrap/account.yaml)).
- **CI can't change its own roles.** A person sets them up with [bootstrap](bootstrap/README.md). The roles that CI makes for our functions have a limit that it can't remove, the permissions boundary `judokisa-app-boundary`. A known gap in the limits is [#820](https://github.com/Judoliitto/judokisa-platform/issues/820). Another: an alert list is meant to send email only, but CI may change a list's access policy, so that isn't a hard limit ([#1118](https://github.com/Judoliitto/judokisa-platform/issues/1118)).

**Update this section in the same pull request as the resources.**

For the exact resources, see the log of the last run of Deploy staging, or `.pulumi/stacks/judokisa/staging.json` in the state bucket, which needs access to the account. Both show what Pulumi remembers, not what is in AWS at the moment.

## Deploying to staging

[Deploy staging](../.github/workflows/deploy-staging.yml) starts by itself after a merge to `main`, one run at a time:

1. **Ready to deploy?** The checks on `main` have passed, `main` has nothing newer, and something other than documentation has changed since the last deploy. The log says why a commit was let through or not. Checks and Local stack each start a run, so the first of the two normally ends here ([deploy-gate.mjs](../tools/ci/deploy-gate.mjs)).
2. **Preview** compares the code with the state and runs the [policies](policy/index.ts). It also tries to delete the database, only as a preview, which the lock must stop. If anything fails, nothing is deployed.
3. **Deploy** makes the changes with the same policies. It starts `database-setup` before it updates the API, so new code never runs without its tables, and a failed migration leaves the old code running. Then it starts `database-check`, calls the API from the internet, which must answer with rows from the database ([call-api.sh](functions/call-api.sh)), opens the site through CloudFront ([call-site.sh](functions/call-site.sh)), and signs in there as a sample person ([call-sign-in.sh](functions/call-sign-in.sh)).

The website's static files are uploaded before Pulumi updates the pages, because new pages need them at once ([upload-website.sh](functions/upload-website.sh)).

**By hand:** use **Actions → Deploy staging → Run workflow**. This deploys the newest `main`, also when only documentation has changed.

**The first deploy to a new account:** run the workflow once with **Only create the empty stack** ticked. If a later run says that the stack doesn't exist, don't create it again. The state is lost or out of reach, and an empty stack would create everything a second time.

**Public logs:** they show each resource and the kind of change, but no property values.

**Secrets:** `Pulumi.staging.yaml` has plain settings only. The key for secret values is encrypted with KMS and kept in the state. `PULUMI_FALLBACK_TO_STATE_SECRETS_MANAGER` tells Pulumi to read it from there.

## The website

**Address.** It is in the log of each deploy, in the step "Open the site through CloudFront". Pulumi's `protect` stops a deploy that would replace the distribution, because a new one gets a new address. A domain of our own comes with slice 8d.

**What goes where.** `/api/…` goes to the API, `/assets/…` and the icon to the bucket, and everything else to the pages. `/api-docs` is a page.

**The shared cache.** The answer's own `Cache-Control` decides ([conventions §10](../specs/api/conventions.md#10-caching)), and an answer without one isn't kept. A request with an app key, a session or any cookie always goes to our server: [viewer-request.js](src/viewer-request.js) gives it a cache key that nobody else has. Each deploy tries this.

**The visitor's host name.** The same function writes it into `x-forwarded-host`, in place of what the visitor sent. The website needs it to accept a posted form (ADR-0007).

**Static files are never deleted,** so a page that is already open keeps working after a deploy. The names in `assets/` change with the contents, and a version has under 8 MB. They can be deleted by hand if they ever add up.

**Limits.** The pages and the API each let through 20 requests a second, for all visitors together. A page that reads from the API counts in both, and uses two of the account's 1,000 simultaneous Lambda runs ([architecture.md §5](../specs/architecture.md#5-environments)).

## The API

**Package.** The deploy builds it from `apps/api` ([lambda-package.ts](../apps/api/bundle/lambda-package.ts)). To try it and the website's package without AWS, run `pnpm infra:package`.

**Address.** It is in the log of each deploy, in the step "Call the API from the internet". AWS makes a new address for a new API, and apps contain the address, so Pulumi's `protect` stops a deploy that would delete or replace it. It isn't a lock in AWS.

**Who gets an answer.** Everybody, because staging is in open mode (Q208). The API itself authorizes each request. A new environment needs its own mode in [api.ts](src/api.ts), and can't be deployed without one.

**Limit.** Over the limit, API Gateway answers 429 before the API starts. AWS doesn't promise the exact number. The limit also caps the cost ([architecture.md §7](../specs/architecture.md#7-cost-guardrails)).

## Mock sign-in

Anybody can sign in on staging as any sample person, Administrators included, until Cognito replaces the mock in slice 0c (Q220). The mock only tells who signed in: the API checks every right as usual ([§5.4](../specs/developer-experience.md#54-signing-in-locally)). [mock-sign-in.ts](src/mock-sign-in.ts) lists the environments that have it, and the API and the website refuse to start with it in production.

**The key.** Lambda runs several instances of the API, and each must accept the others' tokens. So they read one key from Parameter Store when they start. The deploy makes it if it's missing and never replaces it. The API doesn't start without it.

**To change the key,** for example if it has leaked: a person with access to the account deletes the parameter `/judokisa/staging/mock-sign-in-key` and runs Deploy staging by hand. Instances that are already running keep the old key until AWS stops them, so for a while some sign-ins fail. A deploy that updates the API replaces them all.

**What visitors do there** goes with the next [reset](#resetting-the-database), which also signs everybody out.

## The cost alert

The budget is $20 a month for the whole staging account. The federation's IT admin gets an email when the forecast for the month passes 80 % or 100 % of it, and when 80 % has been spent. The last one is there because AWS makes no forecast before it has about five weeks of costs. The alert stops nothing, and AWS updates the costs only a few times a day.

**The receiver's address** is the GitHub secret `STAGING_COST_ALERT_EMAIL`, so it isn't in the repository or the logs, and it is encrypted in the state. To change it, change the secret and run Deploy staging by hand. Use a role mailbox, not a person's own address: AWS Budgets is a global service, so the address may be kept outside the EU ([architecture.md §4](../specs/architecture.md#4-service-mapping)).

## The site's check

The function [site-check](functions/site-check.ts) calls the site once a minute, as a visitor would. An email comes when it has failed 5 minutes in a row, so about 6 minutes after the site goes down, and another when it answers again. A minute also counts as failed when the function didn't run.

| Call, through CloudFront | Must | Covers |
|---|---|---|
| `/?menneet=1` with a cookie, so that no cached page answers | Answer 200 within 10 seconds | CloudFront, the website, the API and the database |
| `/api/v1/health` | Answer 200 within 10 seconds | The `/api/` path, the API, and the database answering within 1 second |

**Not noticed:** missing static files or broken JavaScript, sign-in, registration, uploads and other pages, a slow answer under 10 seconds, failures that don't last 5 minutes in a row, and trouble only in the network far from Stockholm. **If the whole eu-north-1 region is down, the check, the alarm and the email are down with it.**

**On or off** by `judokisa:siteCheck` in the environment's settings file. Turning it off and deploying removes the function, its schedule, the alarm and the email list.

**The receiver** is the cost alert's mailbox (`STAGING_COST_ALERT_EMAIL`). AWS sends it a confirmation email, and nothing arrives before somebody clicks its link.

## The database

**Locks.** A deploy can't delete or replace the database. Pulumi's `protect` stops it in the preview, and AWS refuses to delete the cluster. The policy `protected-database` requires both, except for clusters whose `Name` tag starts with `throwaway-`, as the trials' do. To get past them on purpose, see [Deleting the database](#deleting-the-database).

**Roles.** `admin` owns the tables, which are in the schema `judokisa`. The API connects as `judokisa_api`, which has only the rights in [roles.ts](../packages/db/src/roles.ts), and only the API's IAM role may use it.

**Functions.** The deploy role has no direct right to connect to the database, so the deploy starts `database-setup` and `database-check` ([database.ts](functions/database.ts)). They take no input, so nobody can send them SQL. They answer only with yes or no, and on an error with the step and a code.

### Migrations and sample data

`database-setup` runs the migrations that the database doesn't have yet, brings the API's rights up to date and loads the [sample data](../packages/db/seed/README.md). The deploy starts it only when its code, a migration, the sample data or a setting has changed. Nobody runs migrations by hand.

- **A merged migration can't be edited.** The next deploy would stop, because the database already has the old one. Add a new migration instead.
- **The sample data only adds rows.** Rows that are there already stay as they are, so an edit in the seed files reaches staging with the next [reset](#resetting-the-database).
- **Competitions that have ended are loaded as completed.** The sample data is written for 22.11.2026 and staging uses the real date. The next reset completes those that have ended since.
- **Only staging gets sample data.** The code names the environment, and the function refuses it everywhere else.
- **The results of Turun Syysjudo 2026** are imported after the sample data, through the same import service as an upload. If the competition shows results already, they stay until the next reset.

### Resetting the database

[Reset staging](../.github/workflows/reset-staging.yml) deletes what testers have made and loads the sample data again, early every Monday. **By hand:** use **Actions → Reset staging → Run workflow**.

- **It keeps** the tables, the list of migrations and the [testers' keys](#keys-for-the-apis-testers). Every other table is emptied, also a new one ([empty.ts](../packages/db/src/empty.ts)).
- **It can't be undone.** During the reset, which takes seconds, pages can lack data.
- **It waits for a deploy** that is running, and a deploy waits for it. If a new deploy starts while a reset is still waiting, GitHub cancels the reset. Run it again by hand.
- **If it fails,** the log tells the step and a code. Run it again: it continues from what is left.
- **It exists only on staging.** The function is made only where the sample data is loaded, and it refuses to run in any other environment.

### Keys for the API's testers

A person with admin access to the account makes, lists and revokes them (`BR-API-023`). Sign in with `aws login --region eu-north-1`, and then, at the repository root:

```sh
infra/functions/app-key.sh staging make tester-1 2027-01-31
```

`list` and `revoke <key ID>` work in the same way. The new key is shown once. Sign out with `aws logout`.

### Deleting the database

The policy has no exception for one cluster, so deleting takes two pull requests. Both are labelled `needs-decision` and Markus merges them ([AGENTS.md](../AGENTS.md#boundaries)). Merge nothing else in between.

1. **Back up.** A person with access to the account makes a full backup with AWS Backup, restores it into a second cluster, checks the data there and then deletes that copy. A backup fails while the cluster is *Idle* or *Inactive*, so connect to it first. Don't count on point-in-time recovery: after a deletion, AWS keeps it only for the recovery period. Whether an AWS Backup copy outlives its cluster hasn't been checked, so find that out before relying on it.
2. **Unlock.** In [database.ts](src/database.ts), set `deletionProtectionEnabled` and `protect` to `false`. Take `protectedDatabase` out of the list in [policies.ts](policy/policies.ts), which switches the rule off for every database, and update what [stack.test.ts](test/stack.test.ts) expects. The deploy only updates the cluster.
3. **Remove.** Remove the cluster and everything that uses it, and put `protectedDatabase` back. Also remove the step "Check that the database can't be deleted" from [Deploy staging](../.github/workflows/deploy-staging.yml). It reads the locks from the deployed state, so after pull request 1 it fails every Preview, also one that makes a new database in place of the old one. Bring the step back with the next database.

**What a reviewer checks:**

- The `Name` tag doesn't change. A name that starts with `throwaway-` switches `protected-database` off without any change to the policy, and the deploy shows only an update. Refuse it on a cluster with data that we keep.
- Only `protected-database` is taken out, and only the cluster that is meant to go is unlocked.
- The description says that the backup was restored and checked.
- The expected deploy of pull request 1 has no replacement and no deletion, and that of pull request 2 deletes only what it lists.

## When something is wrong

"The refresh box" is **Read the real settings from AWS first** in Run workflow.

| Problem | What to do |
|---|---|
| **Someone changed a setting by hand (drift).** A normal run doesn't notice, because it compares the code only with the state | Decide which value is right. If it is the manual one, put it in the code first. Then run with the refresh box ticked: it shows the difference and puts back what the code says |
| **A deploy failed halfway** | Fix the cause and run it again. If Pulumi and AWS disagree about what was made, tick the refresh box |
| **"Database setup failed at …"** | The text names the step or the migration, and a code. The old API code is still running, but the migrations before the failed one stay. Fix the cause in a new pull request. The next deploy continues from the failed migration, which can be edited because it was never applied |
| **"Database setup failed at …: 42P07" or "42701"** (the table or column exists already) | The run may have ended between a migration and the note that it was done. A person with access to the account compares the table with the migration before anything else is merged |
| **"The stack is currently locked"** | Check that no run of Deploy staging is in progress. Then a person with access to the account deletes the file under `.pulumi/locks/` for `judokisa/staging` in the state bucket, and runs with the refresh box ticked |
| **The state is damaged or lost** | A person with access restores the newest good version from the bucket, and runs with the refresh box ticked. Don't create the stack again |
