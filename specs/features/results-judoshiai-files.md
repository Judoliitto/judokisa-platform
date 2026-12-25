# Reading JudoShiai's result files

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `RES` (with [results-interface.md](results-interface.md)) |
| **Requirements** | [§4.7](../requirements/4.07-results-and-video.md), [§6 JudoShiai](../requirements/6-integrations.md#judoshiai-competition-management-software) |
| **UX flows** | F8 step 7 |
| **Depends on** | [results-interface.md](results-interface.md) (the source-neutral results), [domain-model.md](../domain-model.md) §7, [research/judoshiai-integration.md](../research/judoshiai-integration.md) §4 |
| **Last updated** | 26.12.2026 |

## 1. Goal

Turn the files JudoShiai writes after an event into Judokisa's own results. This is the **only** place that knows JudoShiai's formats. It is one way in, not the shape of the integration: a real-time API may replace or join it later (Markus, 26.12.2026).

## 2. The boundary

```
JudoShiai files  →  file adapter (this spec)  ┐
a later API      →  its own adapter           ┴→  neutral results  →  import service  →  tables  →  API and pages
```

| ID | Rule | Source |
|---|---|---|
| `BR-RES-029` | An adapter turns what a source sends into the neutral results of results-interface.md §3.1, and only the import service writes them. JudoShiai's competitor and category numbers, packed scores, points as a code for the winner, `legend`, flags and field names exist only in the file adapter: not in a table, an API answer, a screen or the import service | Markus, 26.12.2026 |
| `BR-RES-030` | Every result class and match gets a key that stays the same when the same source sends it again. From the files: the class from JudoShiai's category number, the match from that and the match number. Both are opaque outside the adapter | §4.7 (idempotent), Q63 |

**Not designed here:** the real-time API, its sender, credentials and message format (Q61, ADR-0006).

## 3. The files

JudoShiai's "Print All" folder. The format is described in the research note and in [the test files' README](../../packages/db/seed/judoshiai/README.md).

| File | Needed | Used for |
|---|---|---|
| `info.json` | Yes | Checking that the files are from this competition |
| `categories.json` | Yes | The class name of each match, and whether the class is finished. `matches.json` gives only the class number |
| `competitors.json` | Yes | Name, club and the entry ID (`id`) |
| `results.json` | Yes | Placements. It lists only those who got one |
| `matches.json` | Yes | Matches. Written only with "Create Statistics" ticked |
| Others | No | Not stored. The medal table is calculated from the placements |

**Not in the files:** the draw system, pools, round and bracket position. They are worked out by `BR-RES-014`.

**The `id` field.** JudoShiai has one free-text ID per competitor, and its CSV import fills it from the "ID" column. It is therefore the *same field* in two uses: in files from the current system it may hold a licence number, and in files made from Judokisa's export it holds the entry ID (BR-REG-114, Q62). The value alone tells which, so only an entry ID of this competition is used (`BR-RES-021`). `coachid`, `belt` and `yob` (written by newer versions) are never imported.

## 4. Reading rules

| ID | Rule | Source |
|---|---|---|
| `BR-RES-017` | An upload is refused with 422, and nothing changes, if a needed file in section 3 is missing, isn't JSON of the expected form, or the files are over 5 MB in all; if the date of `info.json` can be read and is outside the competition's dates; or if a match or placement refers to a class that is in no file | §4.7 |
| `BR-RES-019` | A competitor who is in no file, for example because JudoShiai's privacy setting left them out, is shown as "Nimi ei saatavilla" without a club or a link | Research §4.5, Q67 |
| `BR-RES-020` | Scores, points and time are read as in research §4.3. JudoShiai's points (10, 7, 5, 1; 11 for a draw) are codes for how the match was won, not standings points: the adapter reads from them who won and by which deciding score, and passes no number on. Standings points are `BR-RES-034`. Golden score is `legend & 0x300 = 0x100`, and the time is then shown as the length of golden score alone. A win with code 1 and without a deciding score is a decision (assumption A10). Win codes 1 to 4 give the technique type; higher codes aren't trusted, except for the walkover below. A loser with three shidos has hansoku-make. A match is a walkover when the winner has an ippon, the time is 0 and the code is 9 or 12. A contestant numbered 1 is nobody: a bye when the other side is a competitor, and no match when both sides are nobody | §3 Match History, Q60, assumptions A2 and A3 |

Linking to entries, matching classes to categories and working out the structure use neutral results only, so they are in results-interface.md (`BR-RES-021`, `BR-RES-022`, `BR-RES-014`).

**Win codes.** The adapter gives a win reason (domain-model.md §7), never the code: `walkover` and `hansoku_make` as in `BR-RES-020`; `decision` for a win with code 1 and without a deciding score; otherwise `score`, or `unknown` when nothing tells.

## 5. Importing without the upload screen

| ID | Rule | Source |
|---|---|---|
| `BR-RES-031` | A local command imports a folder of JudoShiai files for one competition through the same adapter, checks and import service as an upload. It prints counts and warning codes without names, and publishes only when the warnings are accepted. It runs against the local stack only and is refused elsewhere. Its files aren't kept in file storage | Markus, 26.12.2026 |

The results pages, the demo data and trial runs use it, so they don't wait for the upload screens.

## 6. Real files stay out

| ID | Rule | Source |
|---|---|---|
| `BR-RES-032` | Real JudoShiai files, and anything copied from them, never enter the repository, tests, fixtures, screenshots, issues, pull requests or CI. Trial runs use invented people; only the check of `BR-RES-033` reads real files. The repository holds JudoShiai files only in `packages/db/seed/judoshiai`, where a generator makes them | Hard rule 3; Markus, 26.12.2026 |
| `BR-RES-033` | The reader may be checked against real files on a developer's computer. The files are read into memory and only parsed: nothing is written to disk, a database or file storage. The output has only counts and error types, with no names, IDs or other values from the files, and so do logs, issues and pull requests about it. It is started by hand and refuses to run in CI | Markus, 26.12.2026 |

**Guard:** `.gitignore` ignores the folder `local-imports/`, where files for a local import belong, and JudoShiai's file names everywhere except the fixture folder. The fixtures' own test fails when a file there differs from what the generator writes.

## 7. Acceptance criteria

### `AC-RES-024` — Results don't depend on JudoShiai's format
Verifies: `BR-RES-029`, `BR-RES-030`
```gherkin
Given made-up results written by hand in the neutral form, with keys such as "a" and "a/1"
And a class without a structure, and a match without score, time and round
When the import service publishes them for Savon Judo 2026
Then the public pages show them like results from files, and leave out what is not known
When the same results are imported again
Then there are no duplicates
And no code outside the file adapter imports from it, except where files are taken in
And no API answer has a JudoShiai number, code or field name
```

### `AC-RES-025` — Importing a folder locally
Verifies: `BR-RES-031`
```gherkin
Given no one has uploaded anything for Savon Judo 2026
When a developer imports the "completed" folder with the local command, without accepting its warnings
Then the counts and warning codes are printed, no name is printed, and nothing is published
When they accept the warnings
Then the Tulokset tab shows the five classes
And the command refuses to run against a database that is not the local stack
```

### `AC-RES-026` — Real files can't be added by accident
Verifies: `BR-RES-032`
```gherkin
When JudoShiai's result files are copied to "local-imports" or any other folder outside the fixtures
Then git ignores them
When a file in the fixture folder is replaced or edited by hand
Then the fixtures' test fails
```

### `AC-RES-027` — Checking real files leaves nothing behind
Verifies: `BR-RES-033`
```gherkin
Given a test server that serves the "completed" and "invalid-unknown-competitor" files
When a developer runs the check against each
Then it prints counts of classes, competitors, matches and placements, and error types with their counts
And the output has no name, club, ID or other value from the files
And no file, table row or stored upload was written
When it is started in CI
Then it refuses to run
```

## 8. Assumptions

| # | Assumption | If it is wrong | How it is checked |
|---|---|---|---|
| A1 | Operators import Judokisa's CSV, and the entry ID comes back in `competitors.json` | Results show but link to nobody | Take the slice's file through a real JudoShiai with made-up people |
| A2 | A third shido is hansoku-make although the file has no mark for it | Such wins show as Ippon | JudoShiai run; Q31, Q34 |
| A3 | A walkover is an ippon with time 0 and code 9 or 12 | Walkovers show as Ippon, or the reverse | JudoShiai run; Q65 |
| A4 | Order within each of two pools: wins, points, then the mutual match. JudoShiai's source does the same with 100, 10, 1 and 0 by default, but the operator can change these values, and settings let it separate three equal ones by score, time or weight, which the files don't tell | The table could show another order or other points than the hall. Placements are not affected | JudoShiai run |
| A5 | Changing capitals to ordinary spelling is right for most names | A name such as "von Essen" or "McKay" is misspelt when unlinked | Seen in the preview |
| A6 | Match numbers follow the order in which matches depend on each other | More classes fall back to the list | Bigger test brackets; JudoShiai run |
| A7 | One JudoShiai database per competition | The second upload would replace the first; the missing-classes warning shows it | Q63 |
| A8 | The files fit in 5 MB | Large competitions are refused | The largest known export has about 1,100 match rows, well below it |
| A9 | Live results can fill the shape in results-interface.md §3.2 | The shape changes; the components take the same parts | ADR-0006 |
| A10 | In golden score `time` counts only golden score, as in the test files; a win with code 1 is a decision | A wrong time or reason is shown | JudoShiai run |
| A11 | The files don't mark a withdrawal from a pool. It is read from a walkover before the competitor's last match, or from an unfought match in a finished pool | Matches that the hall voided would count in the table, for example when an injured competitor missed only the last one. The received places still stand | JudoShiai run |

## 9. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q31, Q34, Q60, Q65 — Walkovers, byes and other ways of winning | As competitor-record.md; in a bye one side is nobody | BR-RES-020 |
| Q63 — Several databases | One set of files is the whole result; several aren't supported in this slice | BR-RES-023, BR-RES-030 |
| Q68 — JudoShiai versions | The files carry no version, so only their form is checked | BR-RES-017 |
