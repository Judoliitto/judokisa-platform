# ADR-0001: Record architecture decisions

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 11.12.2026 |
| **Decider** | Markus Paasovaara |

## Context

Judokisa is built by volunteers who come and go, with AI agents doing much of the coding. The reasons behind technical choices must survive people leaving, and agents must not re-open settled decisions or quietly drift away from them.

## Decision

Significant technical decisions are recorded as short Architecture Decision Records in `specs/adr/`, one file per decision, named `nnnn-short-title.md` and numbered in order.

- **Significant** means hard or expensive to reverse, or affecting several specs: cloud provider, database, identity service, API style, frontend framework, language, infrastructure-as-code tool, integration protocols.
- **Format:** status table · context · decision drivers · options considered · comparison · decision (or recommendation, while Proposed) · consequences · things to verify · sources.
- **Status:** *Proposed* (written, awaiting decision) → *Accepted* (Markus has decided) → optionally *Superseded by ADR-nnnn* or *Rejected*. Claude may write and propose ADRs; only Markus accepts them.
- **Accepted ADRs are not edited** except for status, links and typo fixes. A changed decision gets a new ADR that supersedes the old one.
- **Facts with a shelf life** (prices, service features, limits) are dated and sourced; anything not yet confirmed from official documentation is marked *to verify*.
- `specs/architecture.md` lists every ADR and its status.

## Consequences

- New contributors and agents can read why the system looks the way it does.
- Before production, decisions can still change freely (see specs/README.md *Breaking changes and compatibility*), but the change is recorded as a superseding ADR.
