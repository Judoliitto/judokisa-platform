# JudoShiai result files

What JudoShiai's **Results → Print All** writes for a finished competition, with made-up results
for Savon Judo 2026. For integration tests and the development setup. `pnpm db:seed` loads
only `demo`, for Turun Syysjudo 2026.

There are two kinds. Neither contains JudoShiai code (it is GPL-3.0-or-later).

- **Generated** by [`src/judoshiai-fixtures.ts`](../../src/judoshiai-fixtures.ts), and coherent with
  the seed and sample-data.md. Don't edit them by hand: change the generator and run
  `node packages/db/bin/judoshiai-fixtures.ts`.
- **`trial-run…`**: written by the real JudoShiai 4.5 (commit
  `2099621b92a3f311a476e6c74f534643f71c49a3`) on 26.12.2026
  ([#649](https://github.com/Judoliitto/judokisa-platform/issues/649)). The competitors are the
  seed's made-up ones, but the results are invented apart from the other folders, so Aino Koskinen
  is 7th here. Never change them; the test has their checksums. The three `trial-run-own-export`
  folders are from a second run on the same day
  ([#664](https://github.com/Judoliitto/judokisa-platform/issues/664)), with the file that Judokisa
  exports of Lahden Marraskuun Judo 2026 in the seed. They have only the files that Judokisa reads.

`judoshiai-fixtures.test.ts` (part of `pnpm test`) checks all of this. Files of real competitions
never come here (`BR-RES-032`).

## Folders

| Folder | What it is for |
|---|---|
| `completed` | A full, consistent export with "Create Statistics" ticked |
| `corrected` | The same competition exported again after two corrections. Replaces `completed` |
| `demo` | `trial-run` as results of Turun Syysjudo 2026 (sample-data.md §2.8), generated from it: that competition's name, place, date and entry IDs in the short form, and Oona Pihlajamaa in Aino Koskinen's place. Only the files that Judokisa reads. Match times follow the Finnish competition rules (U11 and U13 2 min, U15 3 min, U18 and older 4 min): `mtime` and the matches' `time` are moved from the hall's times of the trial run. Everything else fought is as in `trial-run`, but the ID that was cut there is whole |
| `invalid-no-matches` | "Create Statistics" was not ticked: no `matches.json`, `medals.json` or `statistics.json` |
| `invalid-stale-matches` | Exported again without the tick into the same folder: new placements, old `matches.json` |
| `invalid-unknown-competitor` | The first match points to competitor 999, who is in no file |
| `trial-run` | 104 competitors, 18 classes, 163 matches, with JudoShiai's Finnish settings |
| `trial-run-no-statistics` | The same without "Create Statistics" |
| `trial-run-privacy` | The same with JudoShiai's privacy setting: classes under 12 and names under 14 hidden. Hidden people are in no `competitors.json` or placement; a hidden class is missing only from `results.json`; all matches stay |
| `trial-run-disqualified` | "Hansoku-make" also ticked for one in the finished pool T11-25/36 and for the winner of P15-50 |
| `trial-run-points` | As `trial-run-disqualified`, with pool points 100, 10, 1 and 0 instead of 10, 1, 0 and 0. T15-36 gets another winner from the same matches |
| `trial-run-own-export` | Lahden Marraskuun Judo 2026 from Judokisa's own export: 164 competitors, all with the short entry ID, 61 classes, 188 matches. Pool points 100, 10, 1 and 0. Withdrawn, with "Hansoku-make" ticked at once: Vanamo Kivisalmi in the pool T18-57 and Elmeri Muurainniemi in the knock-out P11-38 |
| `trial-run-own-export-corrected` | The same after a correction: P11-27 match 22 has another winner, so 3rd and 5th change places |
| `trial-run-own-export-early` | The same exported while P15-66, P11-38, T15-48 and T18-57 were unfinished, and left in place. JudoShiai went on updating its `categories.json`, which says that all are finished |

### Cases in `trial-run`

| Case | Class |
|---|---|
| Knock-out with repechage: 7, 8, 15 and 17 competitors | P15-50, T18-57, P18 avoin, P13 avoin |
| Pool of 3, 4 and 5; two pools of 6 and 7 | T18-44, P13-50, N21-57; T15-36, T15-63; T11-25/36; P11-50, P15-66 |
| Three equal in a pool, separated by score, by nothing that the files tell, and by time | T18-44, P13-50, N21-57 |
| Best of three, two and three matches | T13-40, T13-52 |
| One competitor: `match_status` 32, place 1, no matches | N-48 |
| Not drawn: `match_status` 0, no matches, `numcomp` 0 | P11-27 |
| Not finished: `match_status` 55, no placements | T15-48, P15-38 |
| Withdrew: `flags` bit 2, no place, an unfought match in a finished class, and an ID cut to 30 characters | T15-63 |
| Didn't come to their last matches, but nobody ticked it: walkovers with codes 9 and 12, and still a place | T11-25/36 |
| Third shido in golden score | P11-50 match 3 |
| Hansoku-make: from JudoTimer (loser 0, code 10), and over HTTP (loser 8) | T15-63 match 3, P18 avoin match 4 |
| Decision in golden score | P15-66 match 3 |
| `mtime` 0, because the class name isn't recognised | P13 avoin, P18 avoin |

In `trial-run-disqualified` the pool T11-25/36 has places 1, 2, 3 and 5. P15-50 went back to
`match_status` 55 and lost all its places. Three of its matches keep their score with points 0 and
0, two of them with a bye.

**Not from a real clock:** 17 matches were entered in JudoTimer, and the rest over HTTP with made-up
times. In T18-57 (`mtime` 240) golden scores were entered with 180 seconds of regular time, so some
are shorter than `mtime`. A reader must take their length as unknown. The IDs are whole UUIDs,
because the run was made before the short form of `BR-RES-036`.

Corrections in `corrected`: P15-50 match 9 has another winner, so 3rd and 5th change places. It was
corrected in JudoShiai's own window, so `time` and `date` are unchanged. T15-36 match 2 is an ippon
instead of a waza-ari. It was sent again from JudoTimer, so `time` and `date` are new.

## Categories in the generated folders

| Category | System | Covers |
|---|---|---|
| T18-57 | Knock-out of 8, double repechage | Aino Koskinen's three matches (sample-data.md §6.3), golden score, yuko, walkover (match 8), two 3rds, 5ths and 7ths, three competitors without an entry ID |
| T15-36 | Pool of 4 | Places 1–4, none shared; a decision in golden score (no score, 1 point) |
| P15-50 | Knock-out of 8 with 7 competitors | A bye (match 1) that goes on into the repechage (match 7), hansoku-make from JudoTimer's menu (match 3) and by a third shido (match 4), only one 7th |
| P11-50 | Two pools of 3, semi-finals, final | Two 3rds; the other two have no placement (`pos` 0) |
| T13-40 | Best of three | Third match not needed: nobody on either side |

Only these 27 competitors are in the generated files, not all 142 of the competition. JudoShiai's Finnish
settings would draw 7 competitors as two pools; for P15-50 the operator is assumed to have chosen
the knock-out.

**People:** 24 have an entry in the seed, and `id` is that entry's ID in the short form of
`BR-RES-036`. Milla Hyvönen, Pinja Kallio and Ronja Saarinen are Aino's opponents in
sample-data.md but have no entry in this competition. They stand for competitors added by hand at the venue, with an empty `id`.

## Format

UTF-8 without BOM, one line, no line break at the end. Letters such as Ä are written as they are.
Numbers are integers; missing text is `""`, never `null`. No file carries an export time, version
or ID.

- **`info.json`**: `name`, `date`, `place`. `date` follows the operator's date format, so it is not
  always `YYYY-MM-DD` as here.
- **`categories.json`**: `categories[]` with `ix` (from 10001), `category`, `tatami`, `group`,
  `match_status` (bits: 0 not drawn, 4 unfought matches left; 51 = finished, 32 = one competitor),
  `flags`, `mtime` (match time, seconds; 0 if the class name isn't recognised), `mul`, and
  `matches[]` (`tatami` 0 = the category's own; byes are not counted).
- **`competitors.json`**: `ix`, `id` (the ID from the imported file), `coachid`, `pos` (0 = none),
  `flags` (128 man, 256 woman, 2 disqualified, 4 withdrawn), `last` (in capitals), `first`, `club`,
  `country`, `category`, `belt` (`1.kyu`, `?` when not known; empty if the operator hides grades), then
  `tatami`, `waittime`, `matchnum` and `round` for the next match. The real program leaves various
  numbers there after the last match, so don't use them.
- **`results.json`**: every category, also undrawn and unfinished ones, with `category` (name only),
  `numcomp`, `clubtext`, `nameord` and `competitors[]` with `ix`, `pos`, `first`, `last`, `club`, `country`. No `id`: go through `ix`.
- **`matches.json`**: see below.
- **`medals.json`**, **`statistics.json`**: totals, not needed for results. The order of clubs with
  equal medals is _inferred_.

`nextmatches.json` is left out: it is written only with "Automatic Web Page Update" on.

### `matches.json`

| Field | Meaning |
|---|---|
| `category`, `number` | Category `ix` and match number. Together they identify a match. The round is not given |
| `comp1`, `comp2` | Competitor `ix`. `comp1` wears white by JudoShiai's default (Q165). **1 = nobody** (a bye), on either side or both; 0 = not known yet |
| `score1`, `score2` | `ippon << 16 \| waza-ari << 12 \| yuko << 8 \| hansoku-make 8 \| shidos (0–7)`. JudoTimer's own hansoku-make doesn't set the 8 |
| `points1`, `points2` | Who won, and a code for how (not standings points): 10 ippon, 7 waza-ari, 5 yuko, 1 decision or fewer shidos. 0 and 0 = not fought or cancelled, whatever the other fields say |
| `time` | Seconds. In golden score the regular time is included. 0 when the clock wasn't started |
| `flags` | 0 |
| `date` | Unix time in seconds when the result was stored |
| `legend` | How it was won, plus 256 for golden score |

The matches come tatami by tatami, not in the order of `category`. A match with a bye has 0 in every
result field, unless it became a bye after it was fought.

**`legend` is not reliable above 4.** The list that operators choose from does not match the
numbers in JudoShiai's own code and user guide. These files use the operator's list. 0–4 mean the
same in both. Take the winner from `points` and the kind of win from the scores.

| Number | Operator's list | JudoShiai's code and guide |
|---|---|---|
| 0 | `?` (nothing chosen) | Unknown |
| 1, 2, 3, 4 | `(T)` `(H)` `(C)` `(L)` | Ippon by throw, hold, choke, armlock |
| 9 | `FG` (walkover) | Waza-ari by hold |
| 10 | `HM` (hansoku-make) | Decision |
| 12 | `KG` (walkover) | Walkover |
| 14 | `T` (score by throw, _inferred_) | Not used |
| 15 | `H` (score by hold, _inferred_) | Ippon |
