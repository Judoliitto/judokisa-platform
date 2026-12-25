# Results interface

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `RES` |
| **Requirements** | [§4.7](../requirements/4.07-results-and-video.md) (results interface, results view), [§3 Match History](../requirements/3-core-entities.md#match-history), [§6 JudoShiai](../requirements/6-integrations.md#judoshiai-competition-management-software) |
| **UX flows** | F2 step 5, F8 step 7 |
| **Depends on** | [domain-model.md](../domain-model.md) §7, [competitor-record.md](competitor-record.md), [competitions.md](competitions.md) (BR-CMP-005), [competition-completion.md](competition-completion.md), [registration-organizers.md](registration-organizers.md) (BR-REG-114, BR-REG-120), [authorization.md](../authorization.md) §3, [privacy-and-data.md](../privacy-and-data.md) §11, [research/judoshiai-integration.md](../research/judoshiai-integration.md) |
| **Last updated** | 25.12.2026 |

## 1. Goal

Show the results of a competition so that a parent finds a child's placement in seconds and can follow how each class was decided. The results come from the files JudoShiai writes after the event. The same data shape and components are meant to serve live results later.

## 2. Scope

**In scope** (proposed for slice 7; nothing here is agreed for build)
- Public Tulokset tab at `/kilpailut/<slug>/tulokset`: every class with its placements
- Class page at `/kilpailut/<slug>/tulokset/<classKey>`: placements and matches, drawn as a bracket or a pool table when the structure is known
- Upload of a "Print All" folder in the browser: check, preview, publish, replace
- Linking results to persons by entry ID, so that competitor pages show them
- Medal table by club (optional, Q160)

**Out of scope**
- Live results, the match list, a venue uploader and JudoShiai credentials: a later slice, after ADR-0006 (Q61). `AC-CMP-021` and `AC-AUTH-012` belong there
- The JudoShiai file with entry IDs: registration-organizers.md (`AC-REG-111`, `AC-REG-117`), built in the same slice
- Results from the current system (`features/migration.md`), the review queue, linking a result by hand, and reports of a wrong result (§4.17)
- Kata and team results: only individual classes are imported
- Taking published results down without replacing them: until it is built, a wrong upload can only be replaced

## 3. Data

### 3.1 The files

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

### 3.2 Changes to the data model

Made in domain-model.md §7 by the issues that build them.

| Entity | Field | Notes |
|---|---|---|
| ResultsUpload | `uploaded_by_account_id` *(new)*; `app_client_id` nullable | One of the two is set: a person now, a results client later |
| ResultsUpload | `kind` value `final_files` *(new)* | One upload is the whole set of files. `storage_key` names their folder |
| ResultsUpload | `report` json *(new)* | Counts and warning codes with class names. No names of people |
| CompetitionResults *(new)* | `competition_id`, `current_upload_id`, `published_at` | Which upload is shown. Changing it is what publishes (`BR-RES-024`) |
| ResultClass *(new)* | `upload_id`, `key`, `name_as_received`, `category_id` (nullable), `weight_class`, `status`, `competitor_count`, `structure` | One JudoShiai category. `structure` is the kind in section 3.3 |
| Match, Placement | `result_class_id` *(new)*; `category_id` nullable | Nullable because of `BR-RES-022`; the record queries must then read classes without a category |
| Match | `bracket_part`, `bracket_position`, `pool` *(new)* | Set by `BR-RES-014`, null when unknown. `round` is set too |
| Match | Unique key gets `source_upload_id` | Old and new rows exist side by side while results are replaced |
| Win code table | Winning score comes from the scores | The correction announced in competitor-record.md §3 |

### 3.3 The shape the pages draw

`getClassResults` answers with one document. The components draw it without knowing where it came from. A live source can fill the same shape with unfinished matches.

```yaml
key: t18-57
name: T18 -57              # as received
category: { code: T18, nameFi: …, nameEn: … }   # null when unmatched
weightClass: "-57"
status: finished           # scheduled | in_progress | finished
updatedAt: 2026-10-17T15:12:00Z
competitors:               # ref is valid in this document only
  - { ref: c1, name: Aino Koskinen, club: Seinäjoen JS, publicPageId: … }   # publicPageId may be absent
placements:
  - { position: 1, ref: c1 }
matches:
  - number: 11
    status: finished       # scheduled | in_progress | finished
    blue: c1               # a ref, or null when not known yet or a bye
    white: c5
    isBye: false
    winner: blue           # blue | white | null
    winningScore: ippon    # as BR-REC-015
    otherReason: null
    goldenScore: false
    durationSeconds: 117
    score:                 # null without score data; white has the same fields
      blue: { ippon: 1, wazaAri: 0, yuko: 0, shido: 0, hansokuMake: false }
structure:
  kind: knockout           # knockout | pool | two_pools | best_of_three | unknown
  rounds:                  # knockout and the last stage of two_pools
    - { name: final, matches: [11] }
  repechage:               # rounds in order; bronze matches are their last stage
    - { matches: [7, 8] }
  bronze: [9, 10]
  pools:                   # pool and two_pools
    - { name: A, matches: [1, 2], rows: [{ ref: c1, wins: 3, points: 27, rank: 1 }] }
```

Matches in `rounds` are listed from the top of the bracket down, byes included. Position *n* of a round is fed by positions 2*n*−1 and 2*n* of the round before it.

## 4. API

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `listCompetitionResults` | `GET /competitions/{competitionId}/results` | `competition.view_public` | Public read | Every class with its placements. `x-cache: public-live` |
| `getClassResults` | `GET /competitions/{competitionId}/results/{classKey}` | `competition.view_public` | No | Section 3.3. `x-cache: public-live`. Not offered to outside apps while Q159 is open |
| `getClubMedals` | `GET /competitions/{competitionId}/club-medals` | `competition.view_public` | Public read | Optional, Q160. `x-cache: public-live` |
| `uploadResults` | `POST /competitions/{competitionId}/results-uploads` | `results.upload` | No | `multipart/form-data` with the files. `?dryRun=true` checks without publishing. `acceptedWarnings` lists the warning codes the user accepted. `If-Match` names the results being replaced |
| `listResultsUploads` | `GET /competitions/{competitionId}/results-uploads` | `results.view_upload_status` | No | Uploads newest first: when, by whom, counts, warnings, which one is shown. `x-cache: private` |

Added to `api/openapi.yaml` by the issues that build them.

**Permissions:** every action exists already. One **proposed change** to `permissions.yaml`, for Markus to decide with Q161: the condition "Access ends when the competition is Completed" of `results.upload` should say that it applies to the JudoShiai Operator and results clients, not to Administrators.

## 5. UI states

Mockup: [results-mockup.html](../design/results-mockup.html), with [screenshots](../design/reference/README.md#results-of-a-past-competition-slice-7-draft). It draws the public pages and, for later, live results. **The upload screens and the "Kesken" state are not drawn yet.** The words follow the glossary: P15 is a *sarja*, P15 -50 a *painoluokka*.

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Tulokset | Normal | The classes of one category at a time, or all ("Kaikki"), in category order, each with places 1–3 and a link to its page; a search by competitor, club or class that works in the page, shows every placement and is not in the address | F2 |
| Tulokset | No results | No tab. The address answers "Sivua ei löytynyt". The overview of a completed competition says "Tuloksia ei ole vielä julkaistu" | F2 |
| Tulokset | Class not finished | The class without placements, "Kesken" | F2 |
| Tulokset | Search finds nothing | "Ei osumia haulla …" | F2 |
| Class page | Knock-out | Placements, then the matches as a bracket ("Kaavio", first at 1440 px) or round by round ("Kierroksittain", first at 390 px), then repechage and bronze matches | F2 |
| Class page | Pool | Placements, then the pool table and its matches | F2 |
| Class page | Two pools | Placements, then semi-finals and final, then both pool tables and their matches | F2 |
| Class page | Best of three | Placements and the matches | F2 |
| Class page | Structure unknown | Placements and the matches in number order, with "Ottelukaaviota ei ole saatavilla" | F2 |
| Class page | One competitor | The placement if the files give one, otherwise "Ei tuloksia"; and that no matches were fought | F2 |
| Class page | Matches not public | Placements only. Built only if Q159 is answered so | F2 |
| Upload | Empty | What to do in JudoShiai: Print All with "Create Statistics" ticked. Choose the files | F8 |
| Upload | Checked | Numbers of classes, competitors, matches and linked competitors; warnings, each to be accepted; "Julkaise tulokset" | F8 |
| Upload | Refused | What is wrong and how to fix it. The published results stay | F8 |
| Upload | Published | Link to the public tab; earlier uploads | F8 |
| Upload | May not upload | Upload history only, and who can upload | F8 |

## 6. Business rules

### Public results

| ID | Rule | Source |
|---|---|---|
| `BR-RES-001` | Results are public when the competition is `published` or `completed` and an upload has been published for it. Then the Tulokset tab shows. Otherwise the tab is absent and its addresses and operations answer 404, also for a cancelled competition | §4.7, BR-CMP-005 |
| `BR-RES-002` | The tab lists every class of the shown upload with its places 1–3. The class page and the API give all placements received, in order of position, and the class page also names the competitors who got none. Shared places have the same number. Judokisa never calculates, corrects or fills in a placement | §4.7 |
| `BR-RES-003` | The class page also shows every match: both contestants, winner, winning score, scores and shidos, golden score and duration. Whether matches are public is decided in one place in the backend, so an answer can limit them to placements for all classes or for some age groups | §4.7, Q159 (working assumption) |
| `BR-RES-004` | Of a competitor, the public answers hold name, club and, when the name is to be linked, `publicPageId`. They hold no entry ID, JudoShiai ID, licence number, year of birth or grade, and don't say that a competitor is unlinked | §4.14, `BR-REC-012` |
| `BR-RES-005` | A name links to the person's public page if the result is linked and they have a page (`BR-REC-003`). An unlinked, hidden or erased person's name is plain text, with nothing to tell these apart | §4.17, Q13 |
| `BR-RES-006` | JudoShiai writes last names in capitals. A linked competitor whose name matches is shown with the spelling of their entry. Otherwise a name in capitals is shown with only the first letter of each part as a capital. The received name is kept | Assumption A5 |
| `BR-RES-007` | Class pages answer `X-Robots-Tag: noindex` and are in no sitemap. No page or operation gathers one person's matches from the public results | Q159 (working assumption), `BR-REC-002` |

### Drawing a class

| ID | Rule | Source |
|---|---|---|
| `BR-RES-008` | A knock-out is drawn as a bracket from the first round to the final, with byes marked. Repechage and bronze matches are shown apart, as brackets that lead to each bronze match. If they don't form such brackets, they are listed in number order. The page doesn't state which repechage rule was used, because the files don't tell | §4.7, F2 |
| `BR-RES-009` | A pool is drawn as a table of who met whom, with wins and points. A single pool is ordered by the received placements | §4.7, F2 |
| `BR-RES-010` | With two pools, the files don't give the order within each pool. It is calculated: wins, then points (10, 7, 5, 1 as received), then the match between two who are still equal. Three or more still equal share a rank. Who went on is read from the semi-finals. The page says that the order is calculated | Assumption A4 |
| `BR-RES-011` | If the structure is unknown, the class shows its placements and all its matches in number order. A bracket is never guessed | §4.7 |
| `BR-RES-012` | Winner, winning score and the reason for "other" follow `BR-REC-014` and `BR-REC-015`, in the same code as the competitor pages. Results pages show "other" by its reason, such as "Luovutus"; the private record shows "Muu (luovutus)". Blue is JudoShiai's first contestant, white the second | §4.7, §4.17 |
| `BR-RES-013` | The bracket and the pool table can be read in full with a keyboard and a screen reader, and at 390 px without losing information. Winner and judogi colour are never shown by colour alone | §7 Accessibility |
| `BR-RES-014` | The structure is worked out from the class's own matches when they are imported, by the steps in section 6.1, and checked against the placements. If any check fails, the structure is `unknown` | Q162 (working assumption) |

### Upload

| ID | Rule | Source |
|---|---|---|
| `BR-RES-015` | The JudoShiai Operator of the competition, and Administrators, may upload. The operator's right ends when the competition is completed or cancelled; Administrators can still correct a completed one. The Competition Manager and Responsible see the uploads | §4.7, §2.7, Q161 (working assumption) |
| `BR-RES-016` | Uploading is possible from the first day of a `published` competition and for a `completed` one. Otherwise 409 `results_not_open` | §4.7 |
| `BR-RES-017` | An upload is refused with 422, and nothing changes, if a file in section 3.1 is missing, isn't JSON of the expected form, or the files are over 5 MB in all; if the date of `info.json` can be read and is outside the competition's dates; or if a match or placement refers to a class that is in no file | §4.7 |
| `BR-RES-018` | These are warnings, and publishing needs each to be accepted: placements that disagree with the matches (an old `matches.json`), a competitor who is in no file, competitors without a link, classes that match none in Judokisa, unfinished classes, a date that can't be read, and classes of the shown results that are missing from the new ones | §4.7 |
| `BR-RES-019` | A competitor who is in no file, for example because JudoShiai's privacy setting left them out, is shown as "Nimi ei saatavilla" without a club or a link | Research §4.5, Q67 |
| `BR-RES-020` | Scores, points and time are read as in research §4.3. Golden score is `legend & 0x300 = 0x100`, and the time is then shown as the length of golden score alone. A win by one point without a deciding score is a decision (assumption A10). Win codes 1 to 4 give the technique type; higher codes aren't trusted. A loser with three shidos has hansoku-make. A match is a walkover when the winner has an ippon, the time is 0 and the code is 9 or 12. A contestant numbered 1 is nobody: a bye when the other side is a competitor, and no match when both sides are nobody | §3 Match History, Q60, assumptions A2 and A3 |
| `BR-RES-021` | A competitor is linked when `id` is the ID of an individual entry in this competition, in any status, and the received first or last name equals the entry's, ignoring case and accents. If neither name matches, or `id` is anything else, they are not linked and there is a warning. The unknown value is stored only in the upload's file, never in a table, answer or log. Names are never used to find a person. (tools/judoshiai-mock.md §8 still mentions matching by name and club; that belongs to a review queue.) | §4.17, Q62, assumption A1 |
| `BR-RES-022` | A class is matched to a category and weight class of the competition by its name, ignoring spaces and case. A class that matches none is still shown, under the name received, and counts in the records of linked competitors as an individual class | Q163 (working assumption) |
| `BR-RES-023` | Publishing replaces all results of the competition, also seeded ones. Each upload is the whole result, never an addition | §4.7, Q66 |
| `BR-RES-024` | Readers see either the old results or the new ones, never a mixture, also when an import fails half-way. An upload whose `If-Match` isn't the shown one is refused with 412 | §4.7, ADR-0003 |
| `BR-RES-025` | Uploading the files that are already shown changes nothing. Uploading an earlier version again shows it again. Neither makes duplicates | §4.7 |
| `BR-RES-026` | The needed files of every published upload are kept unchanged in file storage. They are never public. All results can be rebuilt from them. A refused or only checked upload is not kept | §4.7, §7 |
| `BR-RES-027` | Competitor pages and private records use only the shown upload. Their figures change with it | §4.17, `BR-REC-018` |

### Medal table

| ID | Rule | Source |
|---|---|---|
| `BR-RES-028` | The medal table counts places 1, 2 and 3 per club, both of two shared thirds included. Clubs are ordered by gold, then silver, then bronze; equal clubs share a rank. A linked competitor counts for the club of their entry, others for the club name received | Q160 (working assumption) |

### 6.1 Working out the structure

Written from the general rules of pools and knock-outs. **JudoShiai's own tables are not used:** they are part of a GPL-3.0-or-later program and must not be copied into this EUPL-1.2 project (AGENTS.md, Licences). Working from the results also avoids needing one table for each national repechage variant.

1. Leave out matches with nobody on either side.
2. **Best of three:** two competitors, two or three matches.
3. **Pool:** 3 to 7 competitors, and every pair has met exactly once.
4. **Two pools:** the matches before the last stage split the competitors into two groups in which every pair has met exactly once. The last stage is two semi-finals between the groups and a final, with or without a bronze match.
5. **Knock-out:** go through the matches in number order. A match belongs to the main bracket while everyone in it is unbeaten, and its round is the number of wins behind them, with a bye as a win. The first round's order is the match numbers; later matches take their place from the two they come from. All other matches are repechage, or bronze when the winner is placed 3rd and has no later match. A repechage or bronze match is fed by the repechage matches its contestants won just before it; its round is the number of repechage wins behind it.
6. **Checks:** every main match is fed by the right two matches, the last one is the only final, and its winner and loser are placed 1st and 2nd. Up to 32 competitors.

Everything else is `unknown`, for example a class in which both contestants of a main match were disqualified. For live results, step 5 also needs the unplayed matches; that is settled with ADR-0006.

*Tried 25.12.2026 with a throwaway script: right for the five classes of the `completed` test files, and for 2,000 made-up brackets of 8 to 32 without repechage. Real files, and repechage above 8 competitors, are not tried yet.*

## 7. Acceptance criteria

People from [sample-data.md](../sample-data.md). "The files" are the folders in `packages/db/seed/judoshiai`, made for Savon Judo 2026. Kaisa Nieminen is an Administrator. "Today" is 22.11.2026 unless stated.

### `AC-RES-001` — Placements of every class
Verifies: `BR-RES-001`, `BR-RES-002`
```gherkin
Given the "completed" files are published for Savon Judo 2026
When a visitor who is not signed in opens its Tulokset tab
Then they see five classes, each with its places 1–3
And T18 -57 lists Aino Koskinen 1st, Ronja Saarinen 2nd, and Nelli Rantakallio and Pinja Kallio both 3rd
And the page of T18 -57 also lists two 5ths and two 7ths
And the page of P11 -50 lists four placements, and names the two who got none without a place
```

### `AC-RES-002` — No results, no tab
Verifies: `BR-RES-001`
```gherkin
Given Lahden Marraskuun Judo 2026 has no published upload
When a visitor opens it
Then there is no Tulokset tab
And its results address and the API answer 404
And the same is true of Rovaniemen Joulujudo 2026, which is cancelled
```

### `AC-RES-003` — Knock-out with a bye
Verifies: `BR-RES-008`, `BR-RES-014`
```gherkin
Given the "completed" files are published
When a visitor opens P15 -50
Then the bracket has four quarter-finals, two semi-finals and a final
And Oskari Tervaoja's quarter-final is marked as a bye
And the final is Rasmus Kantolahti against Jesse Suolahti, won by Suolahti
And the repechage and bronze matches are shown apart from the bracket
```

### `AC-RES-004` — Pool table
Verifies: `BR-RES-009`, `BR-RES-014`
```gherkin
When a visitor opens T15 -36
Then they see one pool of four with six matches
And its order is Oona Vuorensola, Vilma Kaislaranta, Enni Kuusimäki, Unna Koivuranta
And Oona has 3 wins
```

### `AC-RES-005` — Two pools and best of three
Verifies: `BR-RES-010`, `BR-RES-014`
```gherkin
When a visitor opens P11 -50
Then they see two pools of three, two semi-finals and a final
And the pool of Iivari Pajuoja ranks him 1st with 2 wins, and says that the order is calculated
When they open T13 -40
Then they see two matches between Eeva Tervaoja and Lotta Vesakoski, and no third
```

### `AC-RES-006` — Unknown structure shows a list
Verifies: `BR-RES-011`, `BR-RES-014`
```gherkin
Given a class whose matches fit no known structure
And a knock-out class where the winner of the last match is not placed 1st
When a visitor opens either class
Then its placements and all its matches in number order are shown
And no bracket or pool table is drawn, and the page says so
```

### `AC-RES-007` — What a match shows
Verifies: `BR-RES-003`, `BR-RES-012`, `BR-RES-020`
```gherkin
Given the "completed" files are published
When a visitor opens T18 -57 and P15 -50
Then the final of T18 -57 shows Aino Koskinen winning by Ippon in 1:57
And Nelli Rantakallio's win over Matilda Karhulampi shows Waza-ari and golden score
And Kaisla Koskenniska's win over Matilda Karhulampi shows "Luovutus", without a time
And Jesse Suolahti's win over Eino Hiekkaniemi, who got a third shido, shows "Hansoku-make" and three shidos
And Aino's private record shows the same winner and winning score for each of her matches
```

### `AC-RES-008` — Links and plain names
Verifies: `BR-RES-004`, `BR-RES-005`
```gherkin
Given Aino Koskinen is linked and her page is visible
And Nelli Rantakallio is linked and her page is hidden, and Ronja Saarinen is not linked
When a visitor opens T18 -57
Then only Aino's name of the three is a link
And in the API answer Nelli and Ronja have the same fields
And the answer holds no entry ID, JudoShiai ID, year of birth or grade
```

### `AC-RES-009` — Names are readable
Verifies: `BR-RES-006`
```gherkin
Given the files have "HIEKKANIEMI", "Eino" with an entry ID, and "SAARINEN", "Ronja" without one
When a visitor opens their classes
Then the names are shown as Eino Hiekkaniemi and Ronja Saarinen
```

### `AC-RES-010` — Class pages are not indexed
Verifies: `BR-RES-007`
```gherkin
When a visitor opens a class page
Then it has "X-Robots-Tag: noindex"
And it is in no sitemap
```

### `AC-RES-011` — Usable by keyboard, screen reader and phone
Verifies: `BR-RES-013`
```gherkin
When T18 -57, T15 -36 and P11 -50 are opened at 390 px and 1440 px
Then the automated accessibility checks pass
And every match can be reached with the keyboard
And a screen reader gets the round, both names, the winner and the winning score of each match as text
And the page itself does not scroll sideways
```

### `AC-RES-012` — Who may upload
Verifies: `BR-RES-015`, `BR-RES-016`
```gherkin
Given Mikko Rantanen is the JudoShiai Operator of Lahden Marraskuun Judo 2026, which is held today
When he uploads its files
Then the upload is accepted
When Leena Virtanen, its Competition Manager, uploads them
Then the answer is 403, but she sees Mikko's upload in the list
When the competition has been completed and Mikko uploads again
Then the answer is 403
When Kaisa Nieminen uploads corrected files
Then the upload is accepted
And an upload for Tampereen Talvijudo 2026, which starts later, is refused with 409
```

### `AC-RES-013` — Checking before publishing
Verifies: `BR-RES-018`, `BR-RES-021`
```gherkin
Given Kaisa chooses the "completed" files for Savon Judo 2026
When they are checked
Then she sees 5 classes, 27 competitors, 24 of them linked, and a warning of three without a link
And nothing has been published
When she publishes without accepting the warning
Then the answer is 422 and nothing is published
When she accepts it and publishes
Then the results are public
```

### `AC-RES-014` — Files that can't be used
Verifies: `BR-RES-017`
```gherkin
Given the "completed" files are published for Savon Judo 2026
When Kaisa uploads the "invalid-no-matches" files
Then the answer is 422, says that matches.json is missing and tells her to tick "Create Statistics"
When she uploads files whose date is outside the competition's dates, or a file that is not JSON
Then the answer is 422
And the published results have not changed, and none of the refused files is kept
```

### `AC-RES-015` — Files that need a second look
Verifies: `BR-RES-018`, `BR-RES-019`
```gherkin
When Kaisa checks the "invalid-stale-matches" files
Then she is warned that the placements of P15 -50 disagree with its matches
When she checks the "invalid-unknown-competitor" files
Then she is warned that a competitor is in no file
When she accepts the warnings and publishes
Then that competitor is shown as "Nimi ei saatavilla", without a club or a link
```

### `AC-RES-016` — Only an entry ID links
Verifies: `BR-RES-021`
```gherkin
Given files where one competitor's id is a number such as a licence number
And another's is the ID of an entry in a different competition
And a third's is the entry ID of someone with another first and last name
When they are published
Then all three are shown in the results and none is linked
And none of these values is in a results table, an API answer or a log line
And no competitor page shows their results
```

### `AC-RES-017` — A class that Judokisa doesn't know
Verifies: `BR-RES-022`
```gherkin
Given the operator joined two classes in JudoShiai as "P11-27/30"
When the files are published with the warning accepted
Then the tab shows a class with that name
And a linked competitor's page shows their placement in it
```

### `AC-RES-018` — Replacing corrects everything
Verifies: `BR-RES-023`, `BR-RES-027`
```gherkin
Given the "completed" files are published
When Kaisa publishes the "corrected" files
Then P15 -50 has Aapo Saarikoski and Oskari Tervaoja 3rd, and Tuukka Vaahterasalo 5th
And Tuukka's page no longer counts a 3rd place, and Aapo's does
```

### `AC-RES-019` — Seeded results are replaced
Verifies: `BR-RES-023`, `BR-RES-027`
```gherkin
Given Aino's seeded record has 7 competitions, 17 wins and 6 losses
When the "completed" files are published for Savon Judo 2026
Then her record still has 7 competitions, 17 wins and 6 losses
And Savon Judo 2026 shows place 1 and 3–0 once
```

### `AC-RES-020` — Old or new, never both
Verifies: `BR-RES-024`
```gherkin
Given the "completed" files are published
When an import of the "corrected" files stops half-way
Then every public page and record still shows the "completed" results
When two people publish different files for the same competition at the same time
Then one of them gets 412 and the shown results are the other's
And a competition with 1,500 matches and 700 competitors can be replaced
```

### `AC-RES-021` — Sending the same files again
Verifies: `BR-RES-025`
```gherkin
Given the "completed" files are published
When Kaisa publishes them again
Then nothing changes and there are no duplicates
When she publishes the "corrected" files and then the "completed" ones again
Then the "completed" results are shown
```

### `AC-RES-022` — Results can be rebuilt
Verifies: `BR-RES-026`
```gherkin
Given published files have been kept
When the matches and placements are deleted and rebuilt from them
Then the results are the same as before
And no public address gives the files
```

### `AC-RES-023` — Medal table by club
Verifies: `BR-RES-028`
```gherkin
Given a class where two competitors of different clubs share 3rd place
When a visitor opens the medal table
Then both clubs have a bronze from it
And clubs with the same numbers of gold, silver and bronze share a rank
```

## 8. Notifications

None.

## 9. Audit, privacy and logging

- **Audit log:** results published, with the upload ID, who and when.
- **Personal data:** names and clubs of everyone in the files, also people without an entry. Kept indefinitely as sporting history (§7, Q13).
- **Kept files:** they hold everything JudoShiai wrote, perhaps also licence numbers and years of birth, because §4.7 asks for uploads to be stored unchanged. Only the backend can read them.
- **Never logged:** names, clubs, file contents and `id` values. Errors name the file, the class number and a code.
- **Children:** most competitors are minors. The results page belongs in the privacy check before launch (Q11, Q130, Q159).

## 10. Edge cases

- One entry ID on two competitors, because the operator copied a child into a second class: both are linked if the name matches.
- The competition lasts two days and is uploaded after the first: finished classes show placements, the others "Kesken".
- Two class names that give the same `classKey`: the later one gets a number at the end. `+` becomes `plus`, so M +100 is `m-plus100`.
- More rows than one transaction may change: 3,000 is the limit (ADR-0003), and replacing 1,100 matches and 600 placements passes it. The new rows are written in batches, `current_upload_id` is changed last, and old rows are removed afterwards.

### Assumptions

| # | Assumption | If it is wrong | How it is checked |
|---|---|---|---|
| A1 | Operators import Judokisa's CSV, and the entry ID comes back in `competitors.json` | Results show but link to nobody | Take the slice's file through a real JudoShiai with made-up people |
| A2 | A third shido is hansoku-make although the file has no mark for it | Such wins show as Ippon | JudoShiai run; Q31, Q34 |
| A3 | A walkover is an ippon with time 0 and code 9 or 12 | Walkovers show as Ippon, or the reverse | JudoShiai run; Q65 |
| A4 | Order within each of two pools: wins, points, then the mutual match. JudoShiai's source does the same, but can also separate three equal ones by time or weight, which the files don't tell | The table could show another order than the hall. Placements are not affected | JudoShiai run |
| A5 | Changing capitals to ordinary spelling is right for most names | A name such as "von Essen" or "McKay" is misspelt when unlinked | Seen in the preview |
| A6 | Match numbers follow the order in which matches depend on each other | More classes fall back to the list | Bigger test brackets; JudoShiai run |
| A7 | One JudoShiai database per competition | The second upload would replace the first; the missing-classes warning shows it | Q63 |
| A8 | The files fit in 5 MB | Large competitions are refused | The largest known export has about 1,100 match rows, well below it |
| A9 | Live results can fill the shape in section 3.3 | The shape changes; the components take the same parts | ADR-0006 |
| A10 | In golden score `time` counts only golden score, as in the test files; a 1-point win is a decision | A wrong time or reason is shown | JudoShiai run |

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q159 — Are matches and brackets public? | Yes, on class pages that aren't indexed or offered to outside apps, with one place to limit them | BR-RES-003, BR-RES-007 |
| Q160 — Medal table by club | Yes, as the last and optional step | BR-RES-028 |
| Q161 — Who uploads and corrects | Operator until completion, then Administrators | BR-RES-015 |
| Q162 — Which draw systems are drawn | Pool, two pools, best of three, and knock-out up to 32. Others as a list | BR-RES-014 |
| Q163 — Classes made or joined in JudoShiai | Shown under the name received, and counted in records | BR-RES-022 |
| Q13 — Names in results after deletion | Results keep the name | BR-RES-005 |
| Q31, Q34, Q60, Q65 — Walkovers, byes and other ways of winning | As competitor-record.md; in a bye one side is nobody | BR-RES-012, BR-RES-020 |
| Q63 — Several databases | **Not supported in this slice**, although Q63's assumption allows it. One set of files is the whole result | BR-RES-023 |
| Q66 — Redraws and corrections | The newest upload replaces everything | BR-RES-023 |
| Q68 — JudoShiai versions | The files carry no version, so only their form is checked | BR-RES-017 |
| Q11, Q130 — Privacy of minors | Checked before launch | BR-RES-003 |
