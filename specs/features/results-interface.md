# Results interface

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `RES` |
| **Requirements** | [§4.7](../requirements/4.07-results-and-video.md) (results interface, results view), [§3 Match History](../requirements/3-core-entities.md#match-history), [§6 JudoShiai](../requirements/6-integrations.md#judoshiai-competition-management-software) |
| **UX flows** | F2 step 5, F8 step 7 |
| **Depends on** | [domain-model.md](../domain-model.md) §7, [results-judoshiai-files.md](results-judoshiai-files.md) (reading JudoShiai's files), [competitor-record.md](competitor-record.md), [competitions.md](competitions.md) (BR-CMP-005), [competition-completion.md](competition-completion.md), [registration-organizers.md](registration-organizers.md) (BR-REG-114, BR-REG-120), [authorization.md](../authorization.md) §3, [privacy-and-data.md](../privacy-and-data.md) §11, [research/judoshiai-integration.md](../research/judoshiai-integration.md) |
| **Last updated** | 26.12.2026 |

## 1. Goal

Show the results of a competition so that a parent finds a child's placement in seconds and can follow how each class was decided. In this slice the results come from the files JudoShiai writes after the event. The data model, API and pages don't depend on that: the same ones are meant to serve live results later, from another source.

## 2. Scope

**In scope** (slice 7)
- Public Tulokset tab at `/kilpailut/<slug>/tulokset`: every class with its placements
- Class page at `/kilpailut/<slug>/tulokset/<classKey>`: placements and matches, drawn as a bracket or a pool table when the structure is known
- Upload of the results in the browser: check, preview, publish, replace. In this slice they are the files of a JudoShiai "Print All" folder
- Import of such a folder with a local command, for development and trial runs
- Linking results to persons by entry ID, so that competitor pages show them
- Medal table by club (last and optional, Q160)

**Out of scope**
- Live results, a real-time API, the match list, a venue uploader and JudoShiai credentials: a later slice, after ADR-0006 (Q61). `AC-CMP-021` and `AC-AUTH-012` belong there
- The JudoShiai file with entry IDs: registration-organizers.md (`AC-REG-111`, `AC-REG-117`), built in the same slice
- Results from the current system (`features/migration.md`), the review queue, linking a result by hand, and reports of a wrong result (§4.17)
- Kata and team results: only individual classes are imported
- Taking published results down without replacing them: until it is built, a wrong upload can only be replaced

## 3. Data

### 3.1 Neutral results

Results are described in Judokisa's own terms. Where they come from doesn't matter to the tables, the API or the pages (Markus, 26.12.2026). An adapter for each source gives this to one import service:

| Part | Content |
|---|---|
| Source | Which kind of source it is, for now `judoshiai_files` |
| Class | Key, name as received, state, draw structure if known |
| Competitor | Name and club as received, and the entry ID if the source gives one |
| Match | Key, number, both competitors, state (scheduled, in progress, finished), winner, score and shidos per side, win reason, technique type, golden score, duration; phase or pool, round and slot |
| Placement | Competitor and position |

Everything a source may lack is optional: structure, phase, round, slot, score, reason and time. Keys stay the same between sendings (`BR-RES-030`), so writing again never duplicates, and a single match can be updated later without changing the tables. Tables: domain-model.md §7. The only adapter in this slice reads JudoShiai's files: [results-judoshiai-files.md](results-judoshiai-files.md).

### 3.2 The shape the pages draw

`getClassResults` answers with one document. The components draw it without knowing where it came from. A live source can fill the same shape with unfinished matches.

```yaml
key: t18-57
name: T18 -57              # as received
category: { code: T18, name: { fi: …, en: … } }   # null when unmatched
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
    - { name: A, matches: [1, 2], rows: [{ ref: c1, wins: 3, points: 200, rank: 1, withdrew: false }] }   # points and withdrew: BR-RES-034, BR-RES-035; rank is null without a received place
```

Matches in `rounds` are listed from the top of the bracket down, byes included. Position *n* of a round is fed by positions 2*n*−1 and 2*n* of the round before it. That also tells which contestant is drawn on top; the colour doesn't.

`listCompetitionResults` answers `publishedAt` and `classes`. Each class has the same `key`, `name`, `category`, `weightClass`, `status` and `placements`, the number of competitors, and as `competitors` everyone in the class, those with a placement first. It has no matches, scores or withdrawals. The classes are in the order of the competition's categories and weight classes; those that match none are last.

## 4. API

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `listCompetitionResults` | `GET /competitions/{competitionId}/results` | `competition.view_public` | Public read | Every class with its competitors and placements. `x-cache: public-live` |
| `getClassResults` | `GET /competitions/{competitionId}/results/{classKey}` | `competition.view_public` | With a key | Section 3.2. `x-cache: public-live`. Offered to outside apps with a key only (`BR-API-029`, Q159). Without `Access-Control-Allow-Origin`, so pages of other sites can't read it. `X-Robots-Tag: noindex` |
| `getClubMedals` | `GET /competitions/{competitionId}/club-medals` | `competition.view_public` | Public read | Optional. `x-cache: public-live` |
| `uploadResults` | `POST /competitions/{competitionId}/results-uploads` | `results.upload` | No | `multipart/form-data` with the files. `?dryRun=true` checks without publishing, and gives the `version` of the shown results, also when there are none. `acceptedWarnings` lists the warning codes the user accepted. `If-Match` is that `version`: the results being replaced |
| `listResultsUploads` | `GET /competitions/{competitionId}/results-uploads` | `results.view_upload_status` | No | Uploads newest first: when, by whom, counts, warnings, which one is shown; and whether the caller can upload now. `x-cache: private` |

Added to `api/openapi.yaml` by the issues that build them.

**Permissions:** every action exists already. Q161 changed one condition of `results.upload`: access ends at completion for the competition's own staff and results clients, not for Administrators. Q225 gives the action to the Competition Manager instead of the JudoShiai Operator.

## 5. UI states

Mockup: [results-mockup.html](../design/results-mockup.html), with [screenshots](../design/reference/README.md#results-of-a-past-competition-slice-7). It draws the public pages and, for later, live results. The upload screens, the "Kesken" state and a withdrawal from a pool are in [results-upload-mockup.html](../design/results-upload-mockup.html), with [screenshots](../design/reference/README.md#publishing-results-slice-7). Only the upload screens speak of files or JudoShiai. The words follow the glossary: P15 is a *sarja*, P15 -50 a *painoluokka*.

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Tulokset | Normal | All classes ("Kaikki", the first choice of the filter and chosen at first) or those of one category at a time, in category order, each with places 1–3 and a link to its page; classes that match no category are a group of their own, "Muut". The chosen group is in the address (`?sarja=T18`, `kaikki`, `muut`); without one, or with an unknown one, all are shown. Once the competition is completed, Tulokset is its first tab (BR-CMP-005). A search by competitor, club or class that works in the page and is not in the address. It finds everyone who competed, with the class and the place, or "Ei sijoitusta" (in an unfinished class "Kesken"), and no match result. The number of hits is announced to screen readers | F2 |
| Tulokset | Medal table | "Mitalitaulukko", beside "Sarjat" (`?nakyma=mitalit`): a table of the clubs with a medal, with rank, gold, silver, bronze and total (`BR-RES-028`). Without a medal yet, "Mitaleja ei ole vielä jaettu" | F2 |
| Tulokset | No results | No tab. The address answers "Sivua ei löytynyt". The overview of a completed competition says "Tuloksia ei ole vielä julkaistu" | F2 |
| Tulokset | Class not finished | The class without placements, "Kesken" | F2 |
| Tulokset | Search finds nothing | "Ei osumia haulla …" | F2 |
| Class page | Knock-out | Placements, then the matches as a bracket ("Kaavio", first at 1440 px) or round by round ("Kierroksittain", first at 390 px), then repechage and bronze matches. Once the reader has chosen a view, classes open with the one chosen last in that browser | F2 |
| Class page | Pool | Placements, then the pool table and its matches. A short key, beside a pool alone on the web and otherwise under the tables, gives the points and the order, and says that the cells hold standings points, not match scores | F2 |
| Class page | Pool, order not explained | The places as received. When wins, points and the mutual match don't give that order, the note says "Sijoitus tulospalvelun mukaan" | F2 |
| Class page | Pool, a competitor withdrew | Their matches are listed but marked as not counted, and their row has no wins or points. | F2 |
| Class page | Two pools | Placements, then semi-finals and final, then both pool tables and their matches | F2 |
| Class page | Best of three | Placements and the matches | F2 |
| Class page | Structure unknown | Placements and the matches in number order, with "Ottelukaaviota ei ole saatavilla" | F2 |
| Class page | One competitor | The placement if there is one, otherwise "Ei tuloksia"; and that no matches were fought | F2 |
| Class page | Matches not public | Placements only. For an age group limited by `BR-RES-003`; none is at first | F2 |
| Upload | Empty | What to do in JudoShiai: Print All with "Create Statistics" ticked. Choose the files | F8 |
| Upload | Checked | Numbers of classes, competitors, matches and linked competitors; warnings, each with what it concerns (competitors by name, club and class; otherwise the classes) and how to fix it, and each to be accepted; "Julkaise tulokset" | F8 |
| Upload | Refused | Everything that could be found wrong, naming the file and item where known, and how to fix it. The published results stay | F8 |
| Upload | Published | Link to the public tab; the warnings in full, to correct them in JudoShiai; earlier uploads, with the classes of their warnings | F8 |
| Upload | Same files again | That nothing changes, and the warnings in full once more, also the names (none are kept with a publication) | F8 |
| Upload | May not upload | Upload history only, and who can upload | F8 |

**Assumptions of the upload screens,** where the rules say nothing. The mockup numbers them; its U4 is Q167 (answered), and its U5 follows from `BR-RES-017`.

| # | Assumption |
|---|---|
| U1 | The screens are a new "Tulokset" tab of the competition's management pages |
| U2 | Choosing files checks them at once (the dry run). The whole folder may be chosen; only the needed files of results-judoshiai-files.md §3 are sent, and only they count towards the 5 MB |
| U3 | Publishing and replacing each ask for a confirmation |
| U6 | The history lists published uploads only, as refused and checked ones aren't kept (`BR-RES-026`) |
| U7 | After completion the operator is told to ask an Administrator, without a contact address |
| U8 | In an unfinished pool no rank is shown, and the rows keep the order of the draw |
| U9 | The Finnish names of JudoShiai's menus are those of its own Finnish translation |
| U10 | When the connection drops while publishing, the page doesn't claim that nothing changed |

## 6. Business rules

### Public results

| ID | Rule | Source |
|---|---|---|
| `BR-RES-001` | Results are public when the competition is `published` or `completed` and results have been published for it. Then the Tulokset tab shows. Otherwise the tab is absent and its addresses and operations answer 404, also for a cancelled competition | §4.7, BR-CMP-005 |
| `BR-RES-002` | The tab lists every class of the shown results with its places 1–3. The class page and the API give all placements received, in order of position, and the class page also names the competitors who got none. Shared places have the same number. Judokisa never calculates, corrects or fills in a placement | §4.7 |
| `BR-RES-003` | The class page also shows every match: both contestants, winner, winning score, scores and shidos, golden score and duration, as far as they are known. Whether matches are public is decided in one place in the backend, so an answer can limit them to placements for all classes or for some age groups | §4.7, Q159 |
| `BR-RES-004` | Of a competitor, the public answers hold name, club and, when the name is to be linked, `publicPageId`. They hold no entry ID, ID from the source, licence number, year of birth, grade or weigh-in weight, and don't say that a competitor is unlinked | §4.14, `BR-REC-012` |
| `BR-RES-005` | A name links to the person's public page if the result is linked and they have a page (`BR-REC-003`). An unlinked, hidden or erased person's name is plain text, with nothing to tell these apart | §4.17, Q13 |
| `BR-RES-006` | Names may be received in capitals, as JudoShiai writes last names. A name that links to a public page (`BR-RES-005`) and matches that of the entry is shown with the entry's spelling. Every other name is shown as received, except that one in capitals has only the first letter of each part as a capital. A hidden or erased person's name is so spelled exactly as an unlinked one. The received name is kept | Assumption A5 |
| `BR-RES-007` | Class pages answer `X-Robots-Tag: noindex` and are in no sitemap. No page or operation gathers one person's matches from the public results | Q159, `BR-REC-002` |

**Next to `BR-REC-002`, which stays as it is:** a competitor page never tells of a loss, a match or an opponent. A class page shows how that class was decided, so a loss can be seen there, as in the hall. The two stay apart: nothing collects one person's matches or losses for the public. A privacy check comes before launch (Q11, Q130).

### Drawing a class

| ID | Rule | Source |
|---|---|---|
| `BR-RES-008` | A knock-out is drawn as a bracket from the first round to the final, with byes marked. Repechage and bronze matches are shown apart, as brackets that lead to each bronze match. If they don't form such brackets, they are listed under the repechage rounds, in number order within each, with the bronze matches last (Q168). The page doesn't state which repechage rule was used, because that isn't known | §4.7, F2 |
| `BR-RES-009` | A pool is drawn as a table of who met whom, with wins and standings points (`BR-RES-034`). A single pool is always in the order of the received placements. The wins and points only explain it: if they, and the match between two who are equal, give another order, the received one stays and the page says "Sijoitus tulospalvelun mukaan". It doesn't say whether time or weight decided, and weigh-in weights are never published | §4.7, F2, Finnish competition rules §3.2 |
| `BR-RES-010` | With two pools, the order within each pool isn't received. It is calculated: wins, then standings points (`BR-RES-034`), then the match between two who are still equal. Three or more still equal share a rank, because time and weight aren't used. Who went on is read from the semi-finals; if they disagree with the calculated order, those who went on are listed first, the winner before the second. The page says that the order is calculated | Finnish competition rules §3.2, assumption A4 |
| `BR-RES-034` | **Standings points** come from the winning score of each won match: ippon 100, waza-ari 10, yuko 1, decision 0. A win by hansoku-make, three shidos or walkover counts as ippon. Only the winner's deciding score counts (Q164). The values are a rule of the competition rules, kept in one place in the results code. They are not read from a source, and a source's own codes for how a match was won are never shown or added up. If a won match has no known winning score, the pool shows wins but no points | [Finnish competition rules](https://judokisa.fi/media/documents/Kilpailumaaraykset_2025_valmi.pdf) 1.1.2025 §3.2; IJF SOR (2026) 2.5.5.1 for the decision |
| `BR-RES-035` | When a competitor withdraws from a pool or doesn't come to a match, all their matches in that pool are void: no one gets wins or points from them. If it happened in their last pool match, all count. A source that marks a competitor as withdrawn or disqualified is followed, but the mark may not tell when it happened: if all their pool matches were fought, all count. Without a mark a competitor of a finished pool counts as withdrawn if they lost by walkover before their last match, or have a match that was not fought. If nothing else tells which of the two missed that match, it is the one with more such matches, then the one without a place, otherwise both (Q166). Whoever went on from the pool to the semi-finals didn't withdraw from it, so their matches count (Q170). The matches are still listed, and competitor records don't change (`BR-REC-013`) | Finnish competition rules §2.6, §2.7, assumption A11, Q166 |
| `BR-RES-011` | If the structure is unknown, the class shows its placements and all its matches in number order. A bracket is never guessed | §4.7 |
| `BR-RES-012` | Winner, winning score and the reason for "other" follow `BR-REC-014` and `BR-REC-015`, in the same code as the competitor pages. Results pages show "other" by its reason, such as "Luovutus"; the private record shows "Muu (luovutus)". In our tables contestant 1 is blue and contestant 2 white. An adapter puts each competitor on the side of the colour they wore; a source's own order isn't followed | §4.7, §4.17 |
| `BR-RES-013` | The bracket and the pool table can be read in full with a keyboard and a screen reader, and at 390 px without losing information. Winner and judogi colour are never shown by colour alone | §7 Accessibility |
| `BR-RES-014` | The structure is worked out from the class's own matches when they are imported without one, by the steps in section 6.1, and checked against the placements. If any check fails, the structure is `unknown` | Q162 |

### Upload

| ID | Rule | Source |
|---|---|---|
| `BR-RES-015` | The competition's Competition Managers, upload credentials that they issue for it, and Administrators may upload. The managers' and credentials' right ends when the competition is completed or cancelled; Administrators can still correct a completed one. The Competition Responsible sees the uploads | §4.7, §2.7, Q161, Q225 |
| `BR-RES-016` | Uploading is possible from the first day of a `published` competition and for a `completed` one. Otherwise 409 `results_not_open` | §4.7 |
| `BR-RES-018` | These are warnings, and publishing needs each to be accepted: placements that disagree with the matches (for example from an old file; in a pool only when someone with fewer counted wins is placed higher, since points, time and weight can explain the rest), a competitor who is in no file, competitors without a link, classes that match none in Judokisa, unfinished classes, a date that can't be read, and classes of the shown results that are missing from the new ones | §4.7 |
| `BR-RES-021` | A competitor is linked when the received ID is the ID of an individual entry in this competition, in any status, and the received first or last name equals the entry's, ignoring case and accents. If neither name matches, or the ID is anything else, they are not linked and there is a warning. The unknown value is stored only in the kept upload, never in a table, answer or log. Names are never used to find a person. (tools/judoshiai-mock.md §8 still mentions matching by name and club; that belongs to a review queue.) | §4.17, Q62, assumption A1 |
| `BR-RES-022` | A class made, joined or renamed at the venue is published under the name received, and the uploader is warned. A class is matched to a category and weight class of the competition by its name, ignoring spaces and case. A class that matches none is still shown, under the name received, and counts in the records of linked competitors as an individual class | Q163 |
| `BR-RES-023` | Results from files are always the whole result: publishing them replaces everything the competition has, also seeded results, and never adds to it. This is a rule of file imports, not of the data model, which also allows one match to be updated | §4.7, Q66 |
| `BR-RES-024` | Readers see either the old results or the new ones, never a mixture, also when an import fails half-way. An upload whose `If-Match` isn't the shown one is refused with 412 | §4.7, ADR-0003 |
| `BR-RES-025` | Uploading the files that are already shown changes nothing. Uploading an earlier version again shows it again. Neither makes duplicates | §4.7 |
| `BR-RES-026` | The files of every upload published in the browser are kept unchanged in file storage. They are never public. Its results can be rebuilt from them. A refused or only checked upload is not kept | §4.7, §7 |
| `BR-RES-027` | Competitor pages and private records use only the shown results. Their figures change with it | §4.17, `BR-REC-018` |

### Medal table

| ID | Rule | Source |
|---|---|---|
| `BR-RES-028` | The medal table counts places 1, 2 and 3 per club, both of two shared thirds included. Clubs are ordered by gold, then silver, then bronze; equal clubs share a rank. A linked competitor counts for the club of their entry, others for the club name received. Names that differ only in case or spacing are one club; an entry without a club gives the received name, and a placement with no club name at all counts for none | Q160, Q182 |

### 6.1 Working out the structure

Written from the general rules of pools and knock-outs. **JudoShiai's own tables are not used:** they are part of a GPL-3.0-or-later program and must not be copied into this EUPL-1.2 project (AGENTS.md, Licences). Working from the results also avoids needing one table for each national repechage variant.

1. Leave out matches with nobody on either side.
2. **Best of three:** two competitors, two or three matches. Two competitors with one match is a single final, which step 5 draws: Finnish championships and international events use it.
3. **Pool:** 3 to 7 competitors, and every pair has exactly one match, fought or not (`BR-RES-035`). Finnish rules use a pool for up to five; larger ones are accepted because JudoShiai allows them.
4. **Two pools:** the matches before the last stage split the competitors into two groups in which every pair has exactly one match, fought or not. The last stage is two semi-finals, each between the winner of one group and the second of the other, and a final. A source may not tell who won a group, so the check is that each semi-final has one from each (assumption A12). Both losing semi-finalists get bronze; a bronze match is accepted if there is one.
5. **Knock-out:** go through the matches in number order. A match belongs to the main bracket while everyone in it is unbeaten, and its round is the number of wins behind them, with a bye as a win. The first round's order is the match numbers; later matches take their place from the two they come from. All other matches are repechage, or bronze when the winner is placed 3rd and has no later match. A repechage or bronze match is fed by the repechage matches its contestants won just before it; its round is the number of repechage wins behind it. If the source marks one of the two as withdrawn or disqualified, the other goes on also from a match that was not fought, or from a bye in place of a match against them. The final must have been fought.
6. **Checks:** every main match is fed by the right two matches, the last one is the only final, and its winner and loser are placed 1st and 2nd. Nobody is placed better than the one whose win put them out of the class. A competitor without a place is accepted if they withdrew or the source leaves out their name (assumption A12). Up to 32 competitors.

A class that isn't finished has no placements to check: a pool or a best of three is recognized, since all their matches are known, and anything else is `unknown`.

The number of competitors never decides the structure alone. By the Finnish rules a class of 6 to 10 is either two pools (at most five in each) or a knock-out, as the organizer chooses.

Everything else is `unknown`, for example a class in which both contestants of a main match were disqualified. A source that gives the structure itself doesn't need these steps. For live results, step 5 also needs the unplayed matches; that is settled with ADR-0006.

*Tried 25.12.2026 with a throwaway script: right for the five classes of the `completed` test files, and for 2,000 made-up brackets of 8 to 32 without repechage. Tried 26.12.2026 on the files of a real JudoShiai (`trial-run`): right for all 14 finished classes with matches, also knock-outs of 7, 8, 15 and 17 with repechage. Checked 26.12.2026 on real files, in memory (results-judoshiai-files.md §8): all 66 classes, with knock-outs of up to 29.*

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
And Oona has 3 wins and 200 points, Vilma 2 and 20, Enni 1 and 1, and Unna 0 and 0
And Oona's win over Vilma, by decision, gives 0 points
```

### `AC-RES-005` — Two pools and best of three
Verifies: `BR-RES-010`, `BR-RES-014`
```gherkin
When a visitor opens P11 -50
Then they see two pools of three, two semi-finals and a final
And the pool of Iivari Pajuoja ranks him 1st with 2 wins and 101 points, and says that the order is calculated
When they open T13 -40
Then they see two matches between Eeva Tervaoja and Lotta Vesakoski, and no third
```

### `AC-RES-028` — Pool order comes from the results
Verifies: `BR-RES-009`, `BR-RES-034`, `BR-RES-035`
```gherkin
Given a pool where three competitors have the same wins and points, and the received placements order them
When a visitor opens the class
Then the received order is shown, with "Sijoitus tulospalvelun mukaan"
And no weight is shown or in the API answer
Given a pool of four where one competitor didn't come to their second match and those after it
When a visitor opens the class
Then no win or point is counted from any of that competitor's matches, and they are marked as not counted
And if only their last match was a walkover, all their matches count and the winner gets 100 points for it
```

### `AC-RES-029` — Knock-out where someone didn't come
Verifies: `BR-RES-014`, `BR-RES-035`
```gherkin
Given a knock-out class where a competitor marked as withdrawn has a match that was not fought
When a visitor opens the class
Then the bracket is drawn, with the other contestant in the next round
And the same matches without the mark are shown as a list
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
And the answer holds no entry ID, ID from the source, year of birth or grade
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
Given Leena Virtanen is the Competition Manager of Lahden Marraskuun Judo 2026, which is held today
When she uploads its files
Then the upload is accepted
When Heidi Laine, its Competition Responsible, uploads them
Then the answer is 403, but she sees Leena's upload in the list
When the competition has been completed and Leena uploads again
Then the answer is 403
When Kaisa Nieminen uploads corrected files
Then the upload is accepted
And when Kaisa uploads for Tampereen Talvijudo 2026, which starts later, the answer is 409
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

- **Uploaded files** come from outside: only the five file names are accepted, each once; at most 5 MB in all, 500 classes and 10,000 competitors, results or matches in a file, and JSON nested at most 10 deep. Storage keys are made of our own IDs and those names. An answer never repeats a file name or value that was sent, except names, clubs and classes of a readable file to the uploader (Q167).
- **Audit log:** results published, with the upload ID, who and when.
- **Personal data:** names and clubs of everyone in the files, also people without an entry. Kept indefinitely as sporting history (§7, Q13).
- **Kept files:** they hold everything JudoShiai wrote, perhaps also licence numbers and years of birth, because §4.7 asks for uploads to be stored unchanged. Only the backend can read them.
- **Never logged:** names, clubs, file contents and `id` values. Errors name the file, the class number and a code.
- **Children:** most competitors are minors. The results page belongs in the privacy check before launch (Q11, Q130, Q159).

## 10. Edge cases

- A class named by a category's code alone is its open class, as in the file for JudoShiai (BR-REG-114), or the category itself when it has no weight classes.
- Whether a class of the shown results is missing from the new ones is seen from its name, not its key: files of another JudoShiai database have the same class numbers (Q63).
- A competitor whom the source doesn't name is in the warning about unknown competitors, not in the one about links.
- The first and last name of a competitor whose name links are each compared with the entry's (`BR-RES-006`): a part that matches has the entry's spelling, and a part that doesn't is shown as received, without capitals.
- If matches are limited to some age groups (`BR-RES-003`), a class that matches no category shows no matches either, because its age isn't known.
- One entry ID on two competitors, because the operator copied a child into a second class: both are linked if the name matches.
- The competition lasts two days and is uploaded after the first: finished classes show placements, the others "Kesken".
- Two class names that give the same `classKey`: the later one gets a number at the end. `+` becomes `plus`, so M +100 is `m-plus100`.
- More rows than one transaction may change: 3,000 is the limit (ADR-0003), and replacing 1,100 matches and 600 placements passes it. The new rows are written in batches, `current_result_set_id` is changed last, and old rows are removed afterwards.

- The operator uploads while the competition is being completed: the right and the state are checked again when the results are to be shown, and nothing is published (403).
- Publishing stops after the files were stored: they are removed at once. If that isn't possible either, a row in ResultFiles still names them, and the next upload that publishes, of any competition, removes them once they are an hour old. Kept files are never removed: an upload that is still running when the removal of its files starts isn't published.
- There is no file storage outside the local stack before step A10 of slice 0b: files can be checked there, but publishing answers 503. On AWS a request through Lambda holds about 4.5 MB of files, less than the 5 MB here. The largest known export is 0.4 MB (results-judoshiai-files.md §8). A10 lowers the limit to 4 MB (Markus, 31.12.2026).

Assumptions about JudoShiai's files (A1 to A11): [results-judoshiai-files.md](results-judoshiai-files.md#8-assumptions).

## 11. Open questions

| Question | Built | Affects |
|---|---|---|
| Q159 — Are matches and brackets public? (answered) | Yes, on class pages that aren't indexed, and to outside apps with a key (features/open-api.md), with one place to limit them | BR-RES-003, BR-RES-007 |
| Q160 — Medal table by club (answered) | Yes, as the last and optional step | BR-RES-028 |
| Q182 — Which club a placement counts for when information is missing (answered) | The received name; with no club name at all, none | BR-RES-028 |
| Q161 — Who uploads and corrects (answered) | Competition Managers until completion (changed by Q225), then Administrators | BR-RES-015 |
| Q162 — Which draw systems are drawn (answered) | Pool, two pools, best of three, and knock-out up to 32. Others as a list | BR-RES-014 |
| Q163 — Classes made or joined in JudoShiai (answered) | Shown under the name received after a warning, and counted in records | BR-RES-022 |
| Q164 — Which scores count as standings points in a pool | Only the winner's deciding score | BR-RES-034 |
| Q166 — Who missed an unfought pool match | The one with more, then the one without a place, otherwise both | BR-RES-035 |
| Q167 — Names behind upload warnings (answered) | The uploader sees them | BR-RES-018 |
| Q168 — A repechage that forms no bracket (answered) | Listed by round, bronze matches last | BR-RES-008 |
| Q169 — Results first on a completed competition (answered) | Tulokset becomes the first tab; built in #728 | §5 |
| Q170 — Who missed a pool match but went on | They didn't withdraw: their pool matches count | BR-RES-035 |
| Q13 — Names in results after deletion | Results keep the name | BR-RES-005 |
| Q66 — Redraws and corrections | The newest files replace everything | BR-RES-023 |
| Q11, Q130 — Privacy of minors | Checked before launch | BR-RES-003 |
