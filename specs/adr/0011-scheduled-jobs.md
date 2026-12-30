# ADR-0011: Scheduled jobs

| | |
|---|---|
| **Status** | Accepted (23.12.2026): job logic in the application, started once a night by EventBridge Scheduler. The AWS part is verified in slice 0b. Changed 30.12.2026: retention runs with roles of its own |
| **Date** | 23.12.2026 |
| **Decider** | Markus Paasovaara |
| **Affects** | architecture.md §3–§4, developer-experience.md §4–§5, privacy-and-data.md §4.1, operations.md §7 |

## Context

Some rules must act without a user: marking guardian links ended at 18 and telling the family, expiring guardian requests after 30 days, completing competitions nobody completed, and erasing personal data on time. All of them fit one run a night.

Access never depends on a job. Guardian rights end at midnight on the 18th birthday because every request checks the date ([authorization.md §6.1](../authorization.md)). The job records the end and sends the notices.

The building of jobs was parked (#214) until it was decided whether they are built into the application or use AWS services.

## Decision drivers

1. **Rules in one place:** the same tested TypeScript, transactions and audit log as the API (ADR-0010).
2. **Runs locally** without an AWS account (BR-DEV-002, BR-DEV-009).
3. **Safe to miss or repeat:** a run may be late, run twice or overlap another one.
4. **Low cost and little to look after,** with no always-on server (architecture.md §1).
5. **Noticed when it fails,** also when it never starts.

## Options considered

| | A. All in the application | B. All in AWS services | C. Logic in the application, AWS starts it |
|---|---|---|---|
| How | A timer in the API process | The steps are modelled in Step Functions, with small functions | EventBridge Scheduler starts a function that runs our code |
| Reliable start | **No.** Lambda freezes the process between requests, so a timer doesn't fire. It would need an always-on server | Yes | Yes |
| Rules in one place | Yes | No: part of the logic is in AWS definitions | Yes |
| Runs locally | Yes | Only with an emulator | Yes, everything except the schedule |
| Cost | A fixed monthly server cost | Close to zero | Close to zero |
| Maintenance | A server and a guard against two timers running | Another language and tool to learn | One schedule, one function, one queue for failures |

GitHub Actions could also start the job, but production would then depend on the CI system and its access to AWS.

## Decision

**Option C.** AWS decides only *when* a run starts. The application decides everything else.

### How a run works

- **One schedule, one run a night, at 05:00 Europe/Helsinki.** EventBridge Scheduler follows Finnish daylight saving. A time between 03:00 and 04:00 would be skipped on the night the clocks go forward, so that hour is avoided.
- **The run goes through a fixed list of named jobs, one after another.** A job that fails doesn't stop the next ones, but the run as a whole then fails.
- **A second Lambda function runs the same code as the API** with its own start file in `apps/api`. It is separate because it needs a longer time limit (the maximum is 30 minutes) and must never be reachable over HTTP.
- **No SQS queue starts the jobs.** The schedule calls the function directly. SQS is used only to keep failed runs. Whether email needs a queue is decided in #472 and #212.
- **Retention runs apart from the other jobs on AWS** (Markus, 30.12.2026, #941). It is the same code in a function of its own, because a function has one IAM role, and that role decides which database role it can use. It has its own nightly schedule, and the rules and alerts below apply to it too. Locally `pnpm job nightly` still runs every job.

### Rules for every job

| Topic | Rule |
|---|---|
| What is due | Found from the data and the current time, never from "since the last run". A missed night is therefore caught up by the next run (BR-PRV-002) |
| Running twice | Each change checks inside its own transaction that it is still due. A second run finds nothing to do and sends no second notice |
| Overlap | At most one run at a time on AWS (reserved concurrency 1). If two still overlap, the transaction conflict makes the later one check again |
| Transaction size | One person, link or competition per transaction, with its audit entry and notification. Erasing in bulk uses batches of at most 500 rows |
| One bad record | Logged by ID and error code, then skipped. The others are still handled, and the run fails at the end so that somebody looks at it |
| Time | From the injected clock, with dates in Europe/Helsinki |
| Time limit | A job starts no new batch when little time is left. The run then fails, and the retry continues from what is still due |
| Logs | Run ID, job name, counts, record IDs and error codes. No personal data (hard rule 2) |

### Permissions and audit

- A job is not an API operation: it has no address and no `x-permission`. An HTTP endpoint that starts a job must not be added (hard rule 1).
- A job has no role and does not act as an Administrator. It may make only the changes that a business rule gives to the job, such as BR-ID-035, BR-ID-041 and BR-CMP-022.
- On AWS only the schedule and the named operators may start the function. An operator's manual start is recorded by CloudTrail.
- On AWS the `retention` job connects as a database role of its own, the only one of the application that may change or delete audit entries ([privacy-and-data.md §7.1](../privacy-and-data.md#71-database-roles-and-the-audit-table)). It never uses the API's role. The other jobs only add audit entries and never get the retention role; #214 decides which role they use.
- An audit entry made by a job has no acting account or app client, and `via` holds `job:<name>`, for example `job:family`.

### Failures and alerts

1. If the function fails, Lambda runs it again up to two times. This is safe, because running twice is.
2. If it still fails, or the schedule can't start it, the event goes to one dead-letter queue, and the "Failed jobs" alert fires. This needs two settings that point to the same queue: the function's on-failure destination for runs that failed, and the schedule's dead-letter queue for runs that never started.
3. A run that finishes writes a "finished" metric. If there is none in 26 hours, the "Retention or expiry job failed" alert fires. This also catches a schedule that was removed or switched off.

### Locally and in tests

- `pnpm job <name>` runs one job, and `pnpm job nightly` the whole list, through the same handlers. The command refuses to run unless `JUDOKISA_ENV` is `local`.
- `pnpm dev` does **not** start jobs by itself. A job changing data in the middle of development would be confusing, and a laptop is rarely on at 05:00.
- `JUDOKISA_CLOCK` sets the time, for example to a competitor's 18th birthday.
- Tests call the handlers directly with a test clock. Each job has tests for running twice, a missed night, two runs at once and one bad record.

### Jobs known today

| Job | Does | Rule |
|---|---|---|
| `family` | Ends guardian links at 18 and expires old guardian requests, with their notices and the claim invitation at 18. Ends overdue claim invitations, and clears the names typed in requests 30 days after they ended | BR-ID-019, BR-ID-035, BR-ID-041, BR-ID-043 |
| `complete-competitions` | Completes competitions 7 days after they end | BR-CMP-022 |
| `retention` | Erases data whose time has passed | BR-PRV-002 |

Reminders that must leave at a certain hour don't fit a nightly run. They get their own schedule for the same function when they are built.

## Consequences

- Jobs can be built and tested without an AWS account. Only the schedule, the function, the failure queue and the alerts wait for slice 0b.
- Notices from the jobs are stored for sending like any other message, so they reach people when the email outbox exists (#212).
- Until slice 0b nothing runs by itself. That is acceptable, because no environment has real data and access doesn't depend on the jobs.
- Family notices go out at about 05:00. If push messages are added, they must wait for the morning.
- **Cost:** 30 starts a month are far inside the free tier of EventBridge Scheduler (14 million) and Lambda (1 million requests). The alerts cost at most about $0.10 each a month. No new fixed cost of note.

## Things to verify

In slice 0b:
- The schedule starts the function at 05:00 Finnish time, and a forced failure reaches the queue and raises the alert.
- The alarm for a missing run works with a 26-hour window. If CloudWatch can't express that, use the closest window it supports.
- **Rows per transaction:** the batches here fit the limit of 3,000 changed rows (ADR-0003).

## Sources

Read on 23.12.2026.

- EventBridge Scheduler: [time zones and daylight saving](https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html), [at-least-once delivery](https://docs.aws.amazon.com/scheduler/latest/UserGuide/what-is-scheduler.html), [failed events](https://docs.aws.amazon.com/scheduler/latest/UserGuide/configuring-schedule-dlq.html), [pricing](https://aws.amazon.com/eventbridge/pricing/)
- Lambda: [process frozen between invocations](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html), [time limit](https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html), [retries](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html), [reserved concurrency](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html), [pricing](https://aws.amazon.com/lambda/pricing/)
- CloudWatch: [alarms and missing data](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarms-and-missing-data.html), [pricing](https://aws.amazon.com/cloudwatch/pricing/)
- Aurora DSQL: [quotas](https://docs.aws.amazon.com/aurora-dsql/latest/userguide/CHAP_quotas.html)
- [Step Functions pricing](https://aws.amazon.com/step-functions/pricing/)
