<!--
Feature spec template. Copy to features/<area>.md and replace everything in <angle brackets>.
Keep every section; write "None" rather than deleting one. Stay under ~500 lines; split if it grows.
Conventions, ID formats and area codes: specs/README.md.
-->

# <Feature name>

| | |
|---|---|
| **Status** | Planned / Draft / Review / Approved |
| **Area code** | `<AREA>` |
| **Requirements** | <§ links, e.g. [§4.3](../../requirements.md#43-competitor-registration)> |
| **UX flows** | <F4, F5 — or "None"> |
| **Depends on** | <other specs, e.g. domain-model.md, authorization.md> |
| **Last updated** | <DD.MM.YYYY> |

## 1. Goal

<Two or three sentences: what this area lets users do and why. Link to the requirements rather than repeating them.>

## 2. Scope

**In scope**
- <…>

**Out of scope** (with where it is handled, or why it is left out)
- <…>

## 3. Data

<Entities and fields this feature reads or writes. Refer to domain-model.md for definitions; list here only what is specific to this feature: new fields, derived values, indexes, retention.>

| Entity | Field / derived value | Notes |
|---|---|---|
| <…> | <…> | <…> |

## 4. API

<Operations this feature adds. Full contract lives in api/openapi.yaml; this table is the index.>

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `<createRegistration>` | `<POST /v1/competitions/{id}/registrations>` | `<registration.create>` | <No / Public read / Later> | <…> |

## 5. UI states

<Screens and their states, linked to the UX flows. For each screen: empty, loading, normal, error, and permission-denied states, plus anything specific (e.g. "registration closed", "waitlisted").>

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| <…> | <…> | <…> | <F4> |

## 6. Business rules

<One rule per row. A rule is a testable statement about the system, not a UI detail. Cite the requirements section and any open question.>

| ID | Rule | Source |
|---|---|---|
| `BR-<AREA>-001` | <…> | <§4.3> |
| `BR-<AREA>-002` | <…> | <§4.3, Q24 (working assumption)> |

## 7. Acceptance criteria

<Each criterion becomes an automated test whose name starts with its ID. Use people and clubs from sample-data.md only.>

### `AC-<AREA>-001` — <short title>

Verifies: `BR-<AREA>-001`

```gherkin
Given <context>
When <action>
Then <outcome>
```

## 8. Notifications

<Notifications this feature triggers, by ID. Define them in features/notifications.md.>

| ID | Trigger | Recipients |
|---|---|---|
| `NTF-<AREA>-001` | <…> | <…; for minors, their guardians> |

## 9. Audit, privacy and logging

<What goes to the audit log (§2.8), which personal data this feature stores and for how long, and anything that must not be logged.>

## 10. Edge cases

- <Time zones and deadlines (Europe/Helsinki), birthdays at the age 13 and 18 thresholds, concurrent edits, capacity races, deleted or merged persons, missing date of birth on migrated persons, …>

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| <Qn> | <…> | <BR-…, AC-…> |

<New questions found while writing go to open-questions.md first, then here.>
