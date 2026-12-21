# Competition completion and corrections

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `CMP` |
| **Requirements** | [§4.1](../requirements/4.01-competition-lifecycle.md), [§4.7](../requirements/4.07-results-and-video.md) |
| **UX flows** | F8 step 8 |
| **Depends on** | [competitions.md](competitions.md) §5 and §6 (BR-CMP-020 to BR-CMP-023), [authorization.md](../authorization.md) §3 |
| **Last updated** | 21.12.2026 |

Part of the competition area. Its IDs stay in that area (`AC-CMP-015`, `AC-CMP-016`, `AC-CMP-021`, `AC-CMP-022`). Competitions and people come from [sample-data.md](../sample-data.md). "Today" is 22.11.2026 unless stated.

## 1. Acceptance criteria

### `AC-CMP-015` — Completing by hand

Verifies: `BR-CMP-022`

```gherkin
Given Lahden Marraskuun Judo 2026 ends today
When its manager completes it
Then it is completed and its registration is closed
Given Tampereen Talvijudo 2026 ends on 12.12.2026
When its manager tries to complete it on 11.12.2026
Then the request is denied with 409 "competition_not_ended"
```

### `AC-CMP-016` — Corrections after completion

Verifies: `BR-CMP-023`

```gherkin
Given Savon Judo 2026 is completed
When its Competition Responsible corrects its venue
Then the change is saved and audit-logged
When its Competition Manager corrects a category name
Then the change is saved
When its Video Operator replaces the tatami 1 stream with a recording
Then the change is saved
```

### `AC-CMP-021` — JudoShiai credentials end with the competition

Verifies: `BR-CMP-021`, `BR-CMP-022`

Split from `AC-CMP-015` (Markus, 21.12.2026): it needs results credentials. The authorization layer refuses a results credential whose competition is completed or cancelled on every request (authorization.md §3), so completing or cancelling needs no separate step.

```gherkin
Given Lahden Marraskuun Judo 2026 has a JudoShiai credential that uploads successfully
When its manager completes it
Then the next upload with that credential is denied with 401
Given Tampereen Talvijudo 2026 has a JudoShiai credential
When its manager cancels it
Then the next upload with that credential is denied with 401
```

### `AC-CMP-022` — Completed by the job

Verifies: `BR-CMP-022`

Split from `AC-CMP-015` (Markus, 21.12.2026): the scheduled job is parked until the infrastructure architecture is planned, with the email outbox (#212, #214).

```gherkin
Given Tampereen Talvijudo 2026 ends on 12.12.2026 and nobody completes it
When the daily job runs on 19.12.2026
Then it is completed with no completing account
And its managers receive NTF-CMP-004
```
