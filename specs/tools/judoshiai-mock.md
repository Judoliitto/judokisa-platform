# JudoShiai mock (development tool)

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `JSM` |
| **Requirements** | [§4.7](../requirements/4.07-results-and-video.md), [§4.18](../requirements/README.md), [§7 Availability](../requirements/README.md) |
| **UX flows** | F2 (live day), competition staff "on the day" (upload status) |
| **Depends on** | [research/judoshiai-integration.md](../research/judoshiai-integration.md), [sample-data.md](../sample-data.md) §5 |
| **Last updated** | 26.12.2026 |

## 1. Goal

A small program that behaves like JudoShiai running at a venue, as seen from outside. It lets us build and test the results interface, the venue uploader, live results, the match list and match-coming-up notifications without JudoShiai, a venue or a real competition. It replays scripted competition days quickly and repeatably, including faults such as outages, corrections and redraws.

## 2. Scope

**In scope**

- Copies the external interfaces that research section 3 describes, with the same paths, field names and timing:
  1. the **results folder** with the JSON files (and placeholder images);
  2. the **local JSON API** (`POST /json`, port 8088 by default) for `categories`, `matches`, `getcomp` and a restricted `sql`;
  3. a **`.shi`-compatible SQLite file** with the `competitors`, `categories`, `matches` and `info` tables.
- A **scenario engine** that plays a competition on a simulated clock.
- **Fault injection:** outage, slow network, corrections, redraws, missing IDs, GDPR-hidden competitors.
- **Competitor import** from the CSV that Judokisa would export (Q62), including the ID column.
- Deterministic runs (seeded) and **golden fixture output** for contract tests.

**Out of scope**

- Draw logic, bracket progression rules and tie-breaks. Scenarios list the matches explicitly; the mock does not decide who meets whom.
- JudoTimer/JudoInfo binary protocol (port 2310), websockets, HTML results pages, PDF.
- FTP/SFTP upload. Judokisa accepts HTTPS only (Q61), so JudoShiai's SFTP path is not simulated.
- An HTTPS upload from the mock straight to Judokisa (Q61 option C). Added once that upload format is agreed; until then the mock's folder, API and database feed the uploader (option B) or the ingest tests.
- The Judokisa uploader itself (a separate spec, if Q61 = B).
- Any JudoShiai source code. The mock is written from the observed formats only (JudoShiai is GPL-3.0; this repo is EUPL-1.2).

## 3. Data

### 3.1 Scenario file

A scenario is a text file (YAML) in the repository under `tools/judoshiai-mock/scenarios/`. All names, clubs and categories come from [sample-data.md](../sample-data.md) (hard rule 3).

| Section | Content |
|---|---|
| `competition` | name, date, place, number of tatami, JudoShiai `info` values |
| `competitors` | path to a Judokisa CSV export, or inline rows: last, first, birth year, grade, club, country, reg. category, weight, **id** (may be empty), gender, hide_name |
| `categories` | name (e.g. `P11 -30`, written `P11-30` in the files: JudoShiai doesn't recognise the age group with a space), tatami, system (`pool`, `double_pool`, `double_repechage`), competitor order as drawn |
| `matches` | per category: number, blue (competitor ref), white, planned tatami order |
| `timeline` | list of events at simulated times (section 3.2) |
| `encoding` | score/legend encoding table (section 3.3), so Q60 findings can be applied without code changes |

### 3.2 Timeline events

| Event | Effect in the mock |
|---|---|
| `import` | Competitors appear in the DB; `competitors.json` is written (with auto-update on) |
| `draw <category>` | Category matches are created; `categories.json` and `nextmatches.json` are rewritten. A draw of a category that has results is ignored, like JudoShiai's JSON API |
| `start <tatami> <category> <match>` | Match order changes; `nextmatches.json` is rewritten within 1 s |
| `result <match> winner=<blue/white> score=<ippon/waza_ari/yuko/decision/shido/hansoku_make/fusen_gachi/kiken_gachi/both_no_show> gs=<bool> time=<s> type=<throw/hold/choke/armlock>` | `matches` row updated (a repeated result overwrites it); next-match order advances; `categories.json`, `nextmatches.json` and the category image are rewritten. `results.json` is not |
| `correct <match> …` | Same fields as `result`, on a finished match |
| `redraw <category>` | All matches of the category are deleted and recreated with the same numbers |
| `withdraw <competitor>` | Competitor's remaining matches become fusen-gachi for the opponent |
| `print_all` | `info.json`, `results.json`, `medals.json`, `competitors.json`, `categories.json` rewritten, and `matches.json` + `statistics.json` when the scenario sets `create_statistics`; placements computed from the scenario's `final_positions` |
| `outage <duration>` | Stops writing/serving (choose: folder writes paused, API returns connection refused, or both) |
| `slow <ms>` | API responses delayed |
| `edit_competitor <ref> …` | Name or club change, `hide_name` toggle |

### 3.3 Encoding

Default encoding, confirmed by JudoShiai runs on 19.12. and 26.12.2026 (research 4.3):

- score = `ippon<<16 | waza_ari<<12 | yuko<<8 | hm<<3 | shidos`
- points (JudoShiai's codes for how the match was won, not standings points): ippon 10, waza-ari 7, yuko 5, decision or fewer shidos 1, hikiwake 11 / 11
- hansoku-make: the ippon bit on the winner's score. `8` on the loser's only when sent over HTTP; from JudoTimer's menu the loser has 0, or 3 after a third shido
- time: seconds, with the regular time included in golden score; `mtime` of the class is the regular time
- competitor 1 (`comp1`, `blue`) wears white by default (Q165)
- bye: index 1 on the empty side, either or both, and 0 in every result field
- a cancelled match keeps score, time and date, with points 0 and 0
- date: Unix time in seconds (UTC) when the result was stored; corrections overwrite it
- the win code is not checked against the scores; scenarios may send inconsistent pairs on purpose
- legend = win code + `0x100` for golden score

The table stays data in the scenario, not code, so later JudoShiai versions can be followed (Q68).

### 3.4 Output

Into the configured results folder, the same file names as JudoShiai: `info.json`, `categories.json`, `competitors.json`, `results.json`, `matches.json`, `nextmatches.json`, `medals.json`, `statistics.json`, plus `<hex(category)>.svg` placeholders.

The JSON shapes follow research section 3.1 exactly. Files are written atomically (write to a temporary file, then rename), so a reader never sees half a file.

## 4. API

The mock's own local API copies JudoShiai's; it is **not** part of `api/openapi.yaml` and has no `x-permission`, because it is a test double for an outside program and never deployed.

| Operation | Behaviour |
|---|---|
| `POST /json {op:"categories"}` | As JudoShiai |
| `POST /json {op:"matches", tatami}` | Next matches on that tatami |
| `POST /json {op:"getcomp", ix}` | One competitor |
| `POST /json {op:"sql", cmd}` | Only `SELECT` on `competitors`, `categories`, `matches`, `info`; anything else returns an error. Output: array of string arrays, first row = column names |
| `pw` field | If the scenario sets a password, a request without the right one fails, as in JudoShiai |

Control interface (mock only):

- **CLI:** `run <scenario> [--speed 60] [--seed n] [--out dir] [--port 8088] [--until 11:42]`, `step`, `pause`, `inject <event>`
- **Control page:** a minimal local page with the simulated clock, play/pause/speed, the current match per tatami, and buttons for the events in 3.2.

## 5. Business rules

| ID | Rule |
|---|---|
| `BR-JSM-001` | The mock's files and API responses use JudoShiai's field names and structure exactly as documented in the research note; any difference is a bug in the mock or in the note |
| `BR-JSM-002` | Given the same scenario and seed, two runs produce byte-identical files at the same simulated times |
| `BR-JSM-003` | `nextmatches.json` is rewritten within 1 s (simulated time) of any match-order change; `categories.json` on every draw and result; `results.json` and `matches.json` only on `print_all` (Q59, confirmed by a test run). `results.json` carries no `id`; competitors are linked by `ix` through `competitors.json` |
| `BR-JSM-004` | Matches are keyed by `(category index, match number)`; a redraw reuses numbers |
| `BR-JSM-005` | Competitors with `hide_name` are left out of the folder files but present in the API and the DB, as in JudoShiai |
| `BR-JSM-006` | All test data comes from sample-data.md; the mock ships no other names |
| `BR-JSM-007` | The mock contains no JudoShiai code |

## 6. Acceptance criteria

### `AC-JSM-001` — Live day reproduces the sample data
Verifies: `BR-JSM-001`, `BR-JSM-006`
```gherkin
Given the scenario "lahden-marraskuun-judo-2026"
When the mock runs until 11:42 simulated time
Then nextmatches.json lists for tatami 1 "P11 -30" Eetu Lehtinen vs Oliver Nyström as match 1
And results.json lists P11 -27 with Aleksi Vainio 1st, Patrik Sjöberg 2nd, Otto Huttunen and Sisu Leppänen 3rd
```

### `AC-JSM-002` — Deterministic output
Verifies: `BR-JSM-002`
```gherkin
Given the same scenario and seed
When the mock runs twice
Then the results folders are byte-identical
```

### `AC-JSM-003` — Outage and resume
Verifies: `BR-JSM-003`
```gherkin
Given the scenario is running
When an outage of 5 minutes is injected
Then no files are written and the API refuses connections for 5 minutes
And afterwards the files reflect all results entered during the outage
```

### `AC-JSM-004` — Redraw
Verifies: `BR-JSM-004`
```gherkin
Given category "T15 -44" has been drawn and one match finished
When "redraw T15 -44" is injected
Then the matches table has the same match numbers with new competitors and no results
```

### `AC-JSM-005` — Hidden competitor
Verifies: `BR-JSM-005`
```gherkin
Given a competitor with hide_name set
When results are written
Then the competitor is absent from results.json and nextmatches.json
And present in the API op "sql" result for competitors
```

## 7. Scenarios to ship first

1. **`lahden-marraskuun-judo-2026`**: sample-data §5. 3 tatami; categories P11 -27, P11 -30, P11 -34, T11 -25, T13 -40, T15 -44, P15 -55, M -73. Covers ippon, waza-ari and hansoku-make results, one golden score, and a followed competitor (Eetu, Iida) moving up the match list.
2. **`faults`**: the same day with an outage at 11:30, a corrected result, a redraw, a withdrawal (fusen-gachi), a competitor without an ID, and a hidden name.
3. **`speed`**: 8 tatami, 500 matches, played at ×600, to test ingest throughput and the live-update cache.

New people, if needed, are added to sample-data.md first.

## 8. Edge cases

- A competitor with an empty `id` (entered at the venue): the mock emits `id: ""`, and Judokisa must fall back to name + club matching.
- A category with one competitor: no matches; position 1 only.
- A bye: a match with index 1 on the empty side.
- A competitor who withdrew: `flags` bit 2 and no place if the operator ticked it; otherwise walkovers only, and a place.
- An ID longer than 30 characters is cut when the competitor is edited (`edit_competitor`). Judokisa's own is 26 (results-judoshiai-files.md `BR-RES-036`).
- A clock jump (`--until`): all due events are applied in order, and files are written once at the end.

## 9. Open questions

Q59 and Q60 were answered by JudoShiai runs. The triggers and encoding stay config, so the mock can follow later JudoShiai versions.

Two decisions for the product owner:

- **Implementation language:** recommended the same as the backend (ADR-0007 pending), so its fixtures can be shared with the ingest tests.
- **Where it lives:** recommended in this repository under `tools/judoshiai-mock/`.
