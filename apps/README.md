# Judokisa application

A website and an API in TypeScript, with one database. This is what exists today. All of it runs locally, and the API and its database also on AWS, in staging. The target is in [architecture.md](../specs/architecture.md), and what runs on AWS is in [infra/README.md](../infra/README.md#what-runs-on-staging).

## What runs

```mermaid
flowchart LR
  browser([Browser])
  extapp([Outside app])
  subgraph ours[Judokisa]
    web[Website<br/>React Router]
    api[API<br/>/api/v1]
    jobs[Nightly jobs]
    db[(Database<br/>PostgreSQL)]
    files[(Result files)]
  end
  mail[[Email service]]
  video[[YouTube and Vimeo]]

  browser -- pages --> web
  browser -- data and changes --> api
  browser -- embedded videos --> video
  extapp -- public data --> api
  web -- public data --> api
  api -- reads and writes --> db
  api -- uploaded results --> files
  api -- sends from outbox --> mail
  jobs -- due changes --> db
```

| Part | What it does | Code |
|---|---|---|
| Website | Renders public pages on the server, without knowing who the visitor is. What depends on the person is loaded in the browser, straight from the API | [web](web/README.md) |
| API | The only way to the data for the website and outside apps. Described in [openapi.yaml](../specs/api/openapi.yaml) | [api](api/README.md) |
| Nightly jobs | End guardian links at 18, complete old competitions and erase old data. No HTTP address. Started by hand with `pnpm job` | [jobs](api/src/jobs/index.ts) |
| Database | All records, the audit log and the email outbox | [db](../packages/db/) |
| Result files | The JudoShiai files that an organizer has uploaded. No public address | [storage](api/src/storage/storage.ts) |

**Only locally:** the email service is Mailpit and the result files are in a folder. Neither can be turned on in staging or production ([config.ts](api/src/config.ts)).

**Sign-in is a mock** inside the API, locally and on staging. Production refuses it ([mock-sign-in.ts](api/src/mock-sign-in.ts)).

**Not built yet:** the website and the nightly jobs on AWS, sign-in with Cognito, email with SES and the schedule for the jobs ([slices 0b to 0d](../specs/delivery-plan.md#slice-0b--cloud-foundation)), and live results straight from JudoShiai.

## Inside the API

```mermaid
flowchart TB
  request([Request])
  subgraph router[Router, the same for every request]
    who[Who is asking?<br/>account, app key or visitor]
    facts[Load the facts<br/>about the record]
    authz[Authorization<br/>permissions.yaml]
  end
  subgraph modules[Feature modules]
    people[People and access]
    comps[Competitions and entries]
    results[Results and records]
  end
  notify[Notifications]
  db[(Database)]

  request --> who --> facts --> authz
  authz -- allowed --> modules
  people -- event --> notify
  comps -- event --> notify
  modules -- read and write --> db
  notify -- email outbox --> db
```

- **No handler runs before the authorization layer has allowed the request,** whoever calls (hard rule 1, [app.ts](api/src/app.ts)).
- **A change, its audit entry and its emails are saved in one transaction.** Emails are sent afterwards from the outbox ([ADR-0012](../specs/adr/0012-email-outbox-and-secret-links.md)).
- **Public answers are the same for everybody,** so they can be cached (BR-API-007).

| Group | Modules in `api/src` | What it owns |
|---|---|---|
| People and access | [accounts](api/src/accounts/), [persons](api/src/persons/), [delegations](api/src/delegations/), [users](api/src/users/), [app-keys](api/src/app-keys/) | Accounts and roles, people, guardians and other helpers, the administration, keys of outside apps |
| Competitions and entries | [competitions](api/src/competitions/), [registration](api/src/registration/), [clubs](api/src/clubs/) | The calendar, classes and fees, entries and the waiting list |
| Results and records | [results](api/src/results/), [records](api/src/records/) | Results from JudoShiai files, and each competitor's record |
| Notifications | [notifications](api/src/notifications/) | Which email goes to whom, the outbox and the sending |

The groups help to read the code. They aren't enforced: modules call each other's exported functions, also between groups. How to write one is in the [backend conventions](../specs/backend-conventions.md).

## Shared packages

| Package | What it does | Used by |
|---|---|---|
| [authz](../packages/authz/) | Decides every request from `permissions.yaml` | API |
| [db](../packages/db/) | Connection, transactions with retries, migrations and sample data | API and the database functions in `infra/`; the website uses only its clock |
| [results](../packages/results/) | Reads JudoShiai files and counts pools | API, website |
| [api-client](../packages/api-client/) | Typed client made from `openapi.yaml` | Website |
| [ui](../packages/ui/) | Components and design tokens | Website |
| [format](../packages/format/) | Shared formatting | API, website, db, results |
| [log](../packages/log/) | Logging that accepts no personal data | API, website |

**Update this file in the same pull request as a change to the parts or arrows above.**
