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
| `matches.json` | Yes | Matches, not in number order. Written only with "Create Statistics" ticked |
| Others | No | Not stored. The medal table is calculated from the placements |

**The folder is not a snapshot.** After "Print All" JudoShiai goes on writing `categories.json` into the same folder after every result, also without "Automatic Web Page Update". A folder made too early therefore has classes marked finished without placements (`BR-RES-038`).

**Not in the files:** the draw system, pools, round and bracket position, which are worked out by `BR-RES-014`; which colour each contestant wore (`BR-RES-020`); the points the operator chose for pools; and whether a tie in a pool was ever resolved.

**The `id` field.** JudoShiai has one free-text ID per competitor, and its CSV import fills it from the "ID" column. It is therefore the *same field* in two uses: in files from the current system it may hold a licence number, and in files made from Judokisa's export it holds the entry ID (BR-REG-114, Q62) in the short form of section 3.1. The value alone tells which, so only an entry ID of this competition is used (`BR-RES-021`). `coachid`, `belt` and `yob` (written by newer versions) are never imported.

### 3.1 The entry ID in JudoShiai

JudoShiai's dialog for editing a competitor cuts the ID to 30 characters when it is saved, whatever was changed. An entry ID has 36, so everyone edited at the venue would lose their link. The ID is therefore written shorter, without losing anything.

| ID | Rule | Source |
|---|---|---|
| `BR-RES-036` | The file for JudoShiai (BR-REG-114) has the entry ID in a **short form** of exactly 26 characters: the 128 bits of the UUID as one number, most significant bit first, with two zero bits in front, written as 26 digits of five bits in Crockford's base 32 (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`) in capitals, without hyphens or a check character. The first character is therefore 0 to 7. The reader accepts the short form and the ordinary UUID, both in capitals or small letters, and turns either into the entry ID. `I`, `L`, `O` and `U` are not read as other characters. Anything else, also an ID that was cut, is no entry ID: a part of an ID is never matched | Trial run (research §4.1) |

| Entry ID | Short form |
|---|---|
| `0193a5c0-0000-7000-8000-000000004711` | `01JEJW0000E008000000000HRH` |
| `ffffffff-ffff-ffff-ffff-ffffffffffff` | `7ZZZZZZZZZZZZZZZZZZZZZZZZZ` |

**Limit that stays** (from the source, not tried): JudoWeight and JudoShiai's own web page for editing competitors hold only 19 characters of an ID, too few for any entry ID. JudoWeight can't find a competitor by it, but leaves it as it was. Saving a competitor on that web page cuts it, and the link is lost. Whether Finnish competitions scan IDs with JudoWeight is Q171.

### 3.2 What the operator sets up

The instructions to operators say this. The upload screen repeats the last one:

1. **Before importing the competitors, take the Finnish system into use:** Tournament → Properties → Initialize (*Kilpailu → Ominaisuudet → Alusta*), "Finnish System", Apply (*Toteuta*) and OK, then Categories → Properties → "Reset to Defaults" (*Sarjat → Ominaisuudet → Palauta oletusarvot*). A new JudoShiai starts with the international one: other draw systems and match times, and no Finnish age group is recognised. Applying the system alone doesn't change the age groups. JudoShiai shows the name of a class it doesn't recognise in red.
2. **Before the first match, set the pool points to 100, 10, 1 and 0:** Tournament → Properties → Rules (*Kilpailu → Ominaisuudet → Säännöt*), "Ippon value", "Waza-ari value", "Yuko value" and "Hantei value", which are in English also in the Finnish program. A competition made while the Finnish system is in use starts with 10, 1, 0 and 0; one made before that has the right values. With the former a yuko gives nothing, and a pool can get another winner than by the competition rules (`BR-RES-034`). Judokisa shows the places it receives and can't correct this afterwards.
3. **When importing the competitors, map the ID column to the field Id.** Nothing is mapped by default, and without it nobody is linked. **Leave the weight class unmapped:** JudoShiai has only a weight, and would read "-66" as a weigh-in result of 66 kg. The other tips for the import are in registration-organizers.md §10.
4. **Keep the class names of the file,** such as `T18-57`, without a space. From another spelling JudoShiai doesn't recognise the age group, and the length of a golden score is then not known.
5. **Someone withdraws or is disqualified:** tick "Hansoku-make" on the competitor as soon as it is known. Without it JudoShiai counts the walkovers as ordinary wins and still places the one who left. Ticked after a knock-out class is over, it cancels the matches of a finalist, and the class loses all its placements.
6. **Export after the last match, with "Create Statistics" ticked,** and again after every correction, and with JudoShiai's privacy ages set to 0. What is public is decided in Judokisa (Q67).

## 4. Reading rules

| ID | Rule | Source |
|---|---|---|
| `BR-RES-017` | An upload is refused with 422, and nothing changes, if a needed file in section 3 is missing, isn't JSON of the expected form, or the files are over 5 MB in all; if the date of `info.json` can be read and is outside the competition's dates; or if a match or placement refers to a class that is in no file | §4.7 |
| `BR-RES-019` | A competitor who is in no file, for example because JudoShiai's privacy setting left them out, is shown as "Nimi ei saatavilla" without a club or a link. The setting also leaves them out of the placements, so there can be gaps, and leaves a whole hidden class out of `results.json` although `categories.json` and `matches.json` have it. Nothing is filled in | Research §4.5, Q67 |
| `BR-RES-020` | Scores, points and time are read as in research §4.3. JudoShiai's points (10, 7, 5, 1; 11 for a draw) are codes for how the match was won, not standings points: the adapter reads from them who won and by which deciding score, and passes no number on. Standings points are `BR-RES-034`. **Colours:** `comp1` wears white and `comp2` blue, JudoShiai's default and what is used in Finland (Q165). This is one constant in the adapter, because the files don't tell. **Time:** golden score is `legend & 0x300 = 0x100`. `time` then includes the regular time, and the time shown is the length of golden score alone: `time` minus the class's `mtime`. It is not known if `mtime` is 0 or `time` isn't longer. A `time` of 0 is not a time and isn't shown. **Decision:** a win with code 1 and without a deciding score (assumption A10). **Technique type:** win codes 1 to 4. Higher codes aren't trusted, except 9, 10 and 12 for a winner with an ippon. **Walkover:** the winner has an ippon, the time is 0 and the code is 9 or 12. **Hansoku-make:** the loser has three shidos or the hansoku-make bit, or the winner has an ippon and the code is 10. JudoTimer's own hansoku-make leaves nothing in the scores, so without the code it is read as an ippon | §3 Match History, Q60, Q165, assumptions A2 and A3 |
| `BR-RES-037` | **Only the points tell whether a match counts.** With points on either side it is finished; with 0 and 0 it was not fought or was cancelled, and its score, time, date and code are ignored, because a cancelled match keeps them. A contestant numbered 1 is nobody and can be on either side, or both: a bye when the other side is a competitor, no match when both are nobody. 0 is a contestant not known yet | Trial run (research §4.3), Q60 |
| `BR-RES-038` | **The state of a class** comes from `match_status`: 0 is not drawn, so scheduled; `match_status & 4` is unfought matches left, so in progress if any match has points and otherwise scheduled; anything else is finished. But `categories.json` may be newer than the other files (section 3): a class that has no placements and still has a match waiting is unfinished whatever `match_status` says. A match waits when it has no points and a contestant isn't known yet, or both are in `competitors.json` and neither is marked as withdrawn. A class of one competitor is finished without matches, with one placement or none. A competitor with `flags & 2` (hansoku-make) or `flags & 4` (withdrawn) is passed on as withdrawn (`BR-RES-035`). The flag doesn't tell which of the two it was, or when | Trial run (research §4.3, §4.4) |

Linking to entries, matching classes to categories and working out the structure use neutral results only, so they are in results-interface.md (`BR-RES-021`, `BR-RES-022`, `BR-RES-014`).

**Win codes.** The adapter gives a win reason (domain-model.md §7), never the code: `walkover` and `hansoku_make` as in `BR-RES-020`, the walkover first; `decision` for a win with code 1 and without a deciding score; otherwise `score`, or `unknown` when nothing tells.

## 5. Importing without the upload screen

| ID | Rule | Source |
|---|---|---|
| `BR-RES-031` | A local command imports a folder of JudoShiai files for one competition through the same adapter, checks and import service as an upload. It prints counts and warning codes without names, and publishes only when the warnings are accepted. It runs against the local stack only and is refused elsewhere. Its files aren't kept in file storage | Markus, 26.12.2026 |

The results pages, the demo data and trial runs use it, so they don't wait for the upload screens.

## 6. Real files stay out

| ID | Rule | Source |
|---|---|---|
| `BR-RES-032` | Real JudoShiai files, meaning those of real competitions, and anything copied from them, never enter the repository, tests, fixtures, screenshots, issues, pull requests or CI. Trial runs use invented people; only the check of `BR-RES-033` reads real files. The repository holds JudoShiai files only in `packages/db/seed/judoshiai`. A generator makes them, except the `trial-run` folders: the program itself wrote those in the trial run of 26.12.2026, with people from the seed. Those trial-run files, with invented people only, may stay in git (Markus, 26.12.2026) | Hard rule 3; Markus, 26.12.2026 |
| `BR-RES-033` | The reader may be checked against real files on a developer's computer. The files are read into memory and only parsed: nothing is written to disk, a database or file storage. The output has only counts and error types, with no names, IDs or other values from the files, and so do logs, issues and pull requests about it. It is started by hand, with `node packages/results/bin/check-files.ts <address of the folder>`, and refuses to run in CI | Markus, 26.12.2026 |

**Guard:** `.gitignore` ignores the folder `local-imports/`, where files for a local import belong, and JudoShiai's file names everywhere except the fixture folder. The fixtures' own test fails when a file there differs from what the generator writes, or a `trial-run` folder from its recorded checksum, and when a trial run names someone who isn't in sample-data.md.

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

Checked on 26.12.2026 by running JudoShiai 4.5 (commit `2099621`) with 104 invented competitors in 18 classes ([#649](https://github.com/Judoliitto/judokisa-platform/issues/649)). The files are in the `trial-run` folders.

| # | Assumption | Trial run | If it is wrong |
|---|---|---|---|
| A1 | Operators import Judokisa's CSV, and the entry ID comes back in `competitors.json` | **Confirmed** for the whole ID; the dialog cuts it to 30 characters, hence `BR-RES-036`. The short form of Judokisa's own export came back whole for all 164 competitors, also for those edited in the dialog (step 7.12) | Results show but link to nobody |
| A2 | A third shido is hansoku-make although the file has no mark for it | **Confirmed.** A hansoku-make given in JudoTimer has no mark either, only code 10 if the operator chose it | Such wins show as Ippon; Q31, Q34 |
| A3 | A walkover is an ippon with time 0 and code 9 or 12 | **Confirmed** when the clock was not started. The operator chooses the code by hand | Walkovers show as Ippon, or the reverse; Q65 |
| A4 | Order within each of two pools: wins, points, then the mutual match | **Order confirmed, values corrected.** The Finnish default is 10, 1, 0 and 0, not 100, 10, 1 and 0 (section 3.2). Three equal ones are separated by score, then time, then weight. If that doesn't help, they still get places 1, 2 and 3, and the files don't tell | The table could show another order or other points than the hall. Placements are not affected |
| A5 | Changing capitals to ordinary spelling is right for most names | Not checked | A name such as "von Essen" or "McKay" is misspelt when unlinked. Seen in the preview |
| A6 | Match numbers follow the order in which matches depend on each other | **Confirmed.** The steps of results-interface.md §6.1 were right for all 14 finished classes with matches, also knock-outs of 7, 8, 15 and 17 with repechage | More classes fall back to the list |
| A7 | One JudoShiai database per competition | Not checked | The second upload would replace the first; the missing-classes warning shows it; Q63 |
| A8 | The files fit in 5 MB | 104 competitors and 163 match rows are about 65 kB. The largest known export has about 1,100 match rows | Large competitions are refused |
| A9 | Live results can fill the shape in results-interface.md §3.2 | Not checked | The shape changes; the components take the same parts; ADR-0006 |
| A10 | In golden score `time` includes the regular time, which is the class's `mtime`; a win with code 1 is a decision | **Time corrected:** 3:00 and 0:35 of golden score gave 215. `mtime` is 0 for a class name that JudoShiai doesn't recognise, and for every class when its age groups are not the Finnish ones (section 3.2). If the hall used another match time than `mtime`, the length is wrong or unknown. **Decision confirmed;** fewer shidos at full time also gives code 1, and looks the same but for the shidos | A wrong time or reason is shown |
| A11 | A withdrawal is read from the hansoku-make flag if the operator ticked it, and otherwise from a walkover before the competitor's last match or an unfought match in a finished pool | **Corrected:** the files do have a mark, `flags & 2`, but only when ticked. `flags & 4` (withdrawn) is from the source and was not seen | Matches that the hall voided would count in the table, for example when an injured competitor missed only the last one. The received places still stand |
| A12 | In the checks of results-interface.md §6.1, a competitor may lack a place only if they withdrew or the files leave out their name, and in two pools it is enough that each semi-final has one competitor from each pool, as the files don't tell who won a pool | The knock-outs and classes of the trial run pass | Classes are shown as a list although the draw is known, or a wrong placement is not noticed |

**With Judokisa's own export** (step 7.12, 26.12.2026, [#664](https://github.com/Judoliitto/judokisa-platform/issues/664)): the file of Lahden Marraskuun Judo 2026, downloaded from the API, went through the Finnish program with the steps of section 3.2 and came back through the upload. All 164 competitors in 61 classes were linked, every class matched its category, and no warning was given. Names, clubs with a comma, grades and sexes came back as sent; a missing grade comes back as `?`. The results were entered over HTTP, not with JudoTimer.

**Not tried:** a draw, both disqualified, more than 17 competitors in a class, and a real weigh-in station.

**Real files** (`BR-RES-033`), checked on 26.12.2026 from an older competition on the current site, whose JudoShiai version isn't known. Counts only:
- All five files were accepted: 66 finished classes, 624 competitors, 1,105 matches and 412 placements, in about 360 kB. Every class got its structure: 42 knock-outs (up to 29 competitors), 19 pools, 4 best of three and one two pools. No placement disagreed with the matches (A6, A8).
- In four of the knock-outs, someone marked with `flags & 2` left before the end. The other one goes on without points, or their next match is a bye. The reader now follows this (results-interface.md §6.1).
- The date in `info.json` was empty, so it can't be checked and gives the warning.
- The win code was 0 in all fought matches. Walkovers and techniques can't be told then: 16 ippons without a time are shown as Ippon (A3). No match was won by decision.
- The places of all 19 pools agree with the calculated order (A4). For the ways of counting points, see Q164.

## 9. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q31, Q34, Q60, Q65 — Walkovers, byes and other ways of winning | As competitor-record.md; in a bye one side is nobody | BR-RES-020 |
| Q165 — Which colour contestant 1 wears (answered) | White, as one constant in the adapter | BR-RES-020 |
| Q171 — Are IDs scanned with JudoWeight (**important**) | No; the ID stays 26 characters | BR-RES-036 |
| Q63 — Several databases | One set of files is the whole result; several aren't supported in this slice | BR-RES-023, BR-RES-030 |
| Q68 — JudoShiai versions | The files carry no version, so only their form is checked | BR-RES-017 |
