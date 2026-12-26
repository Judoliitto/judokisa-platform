# JudoShiai integration — research findings

| | |
|---|---|
| **Status** | Draft (research note, input for ADR-0006 and `features/results-interface.md`) |
| **Requirements** | [§4.7](../requirements/4.07-results-and-video.md), [§6 JudoShiai](../requirements/6-integrations.md#judoshiai-competition-management-software), Q20, Q31, Q34, Q36 |
| **Sources** | JudoShiai user guide v4.3 (<https://www.judoshiai.org/doku.php?id=judoshiai-en:judoshiai-en>, page dated 27.12.2024); JudoShiai source, git `2099621b`; a local test run of that source (19.12.2026, made-up competition from sample-data.md); a **trial run** of the whole program (26.12.2026, JudoShiai 4.5, 104 invented competitors, [#649](https://github.com/Judoliitto/judokisa-platform/issues/649)), whose files are in [packages/db/seed/judoshiai](../../packages/db/seed/judoshiai/README.md) |
| **Last updated** | 26.12.2026 |

JudoShiai is GPL-3.0-or-later. This note describes its file formats and interfaces as observed facts. No JudoShiai code may be copied into Judokisa (AGENTS.md, Licences).

Source references are `path:line` in the JudoShiai repository.

## 1. Summary

1. **JudoShiai cannot push to an HTTPS API.** Its only built-in way to send data off the venue is **"Results → Copy to Server"**, which uses **FTP or SFTP** to mirror the results folder.
2. **The mirror is near real-time.** It checks the folder about every 2 seconds and uploads changed files, sending `next*` files first.
3. **The live files have gaps.** During the competition they carry the match order and category progress, but **not structured match-by-match results** (score, win type) and **not the standings**. Both come out (`matches.json`, `results.json`) only when the operator runs "Print All". Live, the results exist only in the SQLite database (`.shi`) and through JudoShiai's local web API.
4. **JudoShiai has a local, pull-only JSON API** on the venue network (`POST http://<laptop>:8088/json`). It can return the categories, the next matches per tatami, and **the result of any SQL query on the database**. The password is optional.
5. **Each competitor has a free-text `id` field that the CSV import fills in and the JSON files output again.** If Judokisa exports the competitor list with its own ID in that column, results can be linked to persons exactly instead of by name and club.
6. **JudoShiai doesn't record the technique name** (e.g. o-soto-gari). It records only the score type and, optionally, a technique *type* (throw, hold-down, choke, armlock).
7. **JudoShiai's own GDPR setting can leave young competitors out of the published files.**

**Decision so far (Q61):** Judokisa accepts HTTPS uploads only. The data is sent either by a small **Judokisa uploader** on the JudoShiai laptop (option B: it reads JudoShiai's local JSON API or the `.shi` file read-only) or by an **HTTPS upload added to JudoShiai** (option C). The choice is made later. Options and trade-offs are in section 5.

## 2. Our assumptions checked

| # | Assumption (where) | Verdict | Evidence |
|---|---|---|---|
| A1 | JudoShiai uploads to Judokisa in real time through a results interface (§4.7) | **Partly.** Near real-time, but only as FTP/SFTP file mirroring. JudoShiai can't call an HTTPS API | Guide "Upload Results to a Server"; `judoshiai/ftp.c:1317` (loop), `:1177` (2 s check), `:499` (`next*` sent first) |
| A2 | JudoShiai can make HTTPS calls, so the interface is part of our REST API (ADR-0005) | **No.** libcurl is linked but only used internally. Upload is FTP/SFTP only | `common/svg-common.c:296`; `judoshiai/ftp.c:279` (protocols ftp/sftp) |
| A3 | Data received: competitor list as drawn | **Partly.** `competitors.json` (competitor → category) and bracket images (`.svg`/`.png`). The bracket structure (who meets whom) is only in the `matches` table | `write-results.c:1651`, `print.c:281`, `db.c:106` |
| A4 | Data received: match order per tatami | **Yes.** `nextmatches.json`, rewritten within about 1 s of a change. Gives category and names/clubs only, **no competitor or match ID**. The JSON API `op:"matches"` adds category + match number | `write-results.c:2100–2167`, `main.c:605`, `comm.c:443` |
| A5 | Data received: match results including winning score | **Not live.** `matches.json` (every match: indexes, scores, points, win code, time, date) is written only by "Print All" with "Create Statistics" ticked. Live, results are in the `.shi` `matches` table and reachable through JSON API `op:"sql"` | `write-results.c:1797`, `db-matches.c:2274–2317`, `comm.c:429`; test run |
| A6 | Data received: final standings | **Yes, but only when "Print All" runs** (or competitors are edited / categories drawn with auto-update on). Confirmed in the test run: finishing a category did not rewrite `results.json`. `results.json` has positions per category. Positions are also stored in `categories.pos1..pos8` | `write-results.c:1550`, `:609–655`; `competitors.c:490` |
| A7 | `Match.source_key` = JudoShiai's own match ID (domain-model.md) | **No single ID.** A match is identified by `(category index, match number)`, unique within one `.shi` database. Redrawing a category recreates its matches with the same numbers | `db.c:125` `UNIQUE("category","number")` |
| A8 | Contestants are linked to Person by name + club (domain-model.md) | **Can be exact.** Competitors have a free-text `id` (CSV import column "ID") that comes back out in `competitors.json` (not in `results.json`) | `import.c:39`, `write-results.c:143` |
| A9 | Winning score: Ippon / Waza-ari / Yuko / other (§3 Match History) | **JudoShiai has more detail** (answers most of Q34): a `legend` win code plus bit-packed scores. See 4.3 | `common/common.h:14`, `print.c:2883` |
| A10 | Technique recorded where available (§3, sample-data §5.2 "o-soto-gari") | **No.** Only a technique *type* (throw/hold/choke/armlock), and only if the operator sets it | `common/common.h:17–20`, `common-utils.c:293` |
| A11 | Uploads idempotent by content hash; re-sent after an outage (operations.md) | **Fits.** Files are complete snapshots; after a reconnect the mirror re-sends changed files (it tracks mtime and size). States in between are lost, which is fine for snapshots | `ftp.c:506–540` |
| A12 | Upload status "connected" (§4.7) | **Not available from JudoShiai.** There is no heartbeat, only "last file received". A separate uploader could send one | `ftp.c` |
| A13 | Video Operator / stream links unrelated to JudoShiai (§4.7) | Fits. JudoShiai has its own video features (JudoTimer MJPEG, JudoLive) that we don't use | Guide "Video Stream Setup" |
| A14 | Category eligibility uses birth year (AGENTS.md) | Fits. JudoShiai stores only `birthyear`, not the full date of birth | `db.c:63` |

## 3. Interfaces JudoShiai offers

### 3.1 Results folder + "Copy to Server" (FTP/SFTP)

- The operator sets a results folder ("Results → Print All"). With **Automatic Web Page Update** on, JudoShiai rewrites files there as the competition goes on.
- "Copy to Server": protocol `ftp` or `sftp`, server, port (0 = default), path, user, password and optional SSH key files. A background thread checks the folder every ~2 s and uploads files that changed. `next*` files go first. Subfolders are uploaded only on the first full pass. A log is written to `judoftp_<timestamp>.log`.
- What gets rewritten and when (source, confirmed by the test run; Q59):

| File | Content | Rewritten |
|---|---|---|
| `info.json` | `{name, date, place}` | Print All |
| `categories.json` | `{categories:[{ix, category, tatami, group, match_status, flags, mtime, mul, matches:[{tatami, matches, matched}]}]}` (`matched` = matches played) | Print All, draw, **every result** |
| `competitors.json` | `[{ix, id, coachid, pos, flags, last, first, club, country, category, belt, tatami, waittime, matchnum, round, …}]` | Print All, competitor edits with auto-update (not on draw or results in the test run) |
| `results.json` | `[{category, numcomp, clubtext, nameord, competitors:[{ix, pos, first, last, club, country}]}]`, every placement the system gives: pools down to 8th, knock-outs 5th and 7th too; empty for an unfinished category and for custom draw systems (`write-results.c:415–662`, `:697–720`). **No `id`**: link by `ix` to `competitors.json` | Print All, competitor edits with auto-update (not on results or category completion in the test run) |
| `matches.json` | `[{category, number, comp1, comp2, score1, score2, points1, points2, time, flags, date, legend}]`, all matches, competitor indexes only | Print All with "Create Statistics" |
| `nextmatches.json` | `[{tatami, matches:[{num:0 = previous winner, cat, first1, last1, club1}, {num:1.., cat, first1, last1, club1, first2, last2, club2}]}]` | About 1 s after the match order changes: draw, every result, corrections |
| `medals.json`, `statistics.json` | Medal table, statistics | Print All with "Create Statistics" |
| `<hex(category name)>.png/.map/.html` | Sheet image (file name = hex of the category name, e.g. `5031312d3237` = "P11-27") | `.png` on every result in that category; `.map` on draw and when the category finishes; `.html` on Print All |
| `c-<ix>.txt`, `c-<hex>.txt`, `c-matches.txt`, `c-winners.txt`, `c-ids.txt` | Plain-text helper files for JudoShiai's own web pages (competitor and category data, per-category match and win counts) | Category and match files on draw and every result; `c-winners.txt` when a category finishes |
| `nextm.html`, `nextmatches.html` | Next-matches pages | With `nextmatches.json` |
| `*.html`, `style.css`, `*.js` | Static web results | Print All / auto-update |

- Test-run sequence (Q59): after **draw**, the category files, `categories.json` and `next*` changed. After **each result**, that category's `.png` and `c-<hex>.txt`, `c-matches.txt`, `categories.json` and `next*` changed, within the 3 s we waited. After the **last match of a category**, also its `.map` and `c-winners.txt`. A **correction** (the same match sent again) changed only the `.png` and `next*`. **Print All** added `matches.json`, `medals.json`, `statistics.json` and the per-competitor and per-category `.html` files and rewrote `results.json` and `competitors.json`.
- JudoShiai's own Flutter results app (`flutter/results/lib/utils.dart:227–449`) polls these JSON files about once a second. This confirms they are the intended live feed.

### 3.2 Built-in web server and JSON API (LAN only)

- HTTP on port 8088, HTTPS on 8800 (guide, Communication → Protocol). `POST /json` or `/api` with a JSON body `{op, pw?, …}` (`comm.c:381`):

| `op` | Input | Output |
|---|---|---|
| `categories` | — | `[{index, category, tatami, group, system, numcomp, table, wishsys, status, count, matchedcnt, sysdescr}]` |
| `matches` | `tatami` | Next matches on that tatami: `[{category, number, comp1:{last, first, club, country}, comp2:{…}}]` |
| `getcomp` | `ix` | `{index, last, first, club, country, regcat, cat, weight, ecat?}` |
| `sql` | `cmd` | Any SQL statement, writes included; result as an array of string arrays (first row = column names) |
| `setcomp`, `setweight`, `draw`, `movcat`, `validate`, `accrcard`, `lang` | | Write and admin operations; not for us |

- `GET /matchresult?t=&c=&m=&min=&s1=&s2=&v1=&v2=&h1=&h2=&l=` stores a match result (tatami, category, match, time, scores, votes, hansoku-make, legend). **It has no authentication at all** (`httpd.c:220–223`, `is_accepted()` always true): anyone on the venue network can write results. The test run used it to enter results. `GET /sqlcmd?sql=…` likewise runs any SQL without a password.
- The JSON API `sql` op runs on a read-write connection: the test run inserted and deleted a row through it. A Judokisa uploader must send `SELECT` statements only. Bugs and requests for the maintainers are in [judoshiai-change-requests.md](judoshiai-change-requests.md).
- Security: the password is optional. When set, it is compared as a **CRC32** (`comm.c:390`), which is weak. The API is fine on the venue's own network but must never be exposed to the internet.
- Other ports (guide): 2310 TCP is the communication node for JudoTimer/JudoInfo (an internal binary protocol, `common/websock-protocol.c`), and 2315–2319 are websockets. These are not suitable for us.

### 3.3 Database (`.shi`, SQLite)

Relevant tables (`judoshiai/db.c:57–130`):

- `competitors(index, last, first, birthyear, belt, club, regcategory, weight, visible, category, deleted, country, id, seeding, clubseeding, comment, coachid, tbfromindex)`. Categories are also rows here (index ≥ 10000), as in JudoShiai's internal model.
- `categories(index, category, tatami, deleted, group, system, numcomp, table, wishsys, pos1..pos8, color, abrvcategory, tbfromindex, weightallowance, flags)`
- `matches(category, number, blue, white, blue_score, white_score, blue_points, white_points, time, comment, deleted, forcedtatami, forcednumber, date, legend, forcedsubnumber)`, `UNIQUE(category, number)`
- `info(item, value)`: competition properties (name, date, place, …)

The operator's backups (`shiai_yyyymmdd_hhmmss.shi`) are full copies of this file.

## 4. Data details that affect our model

### 4.1 Identity

- Competitor `index` is an integer unique **within one database**. It is not stable across databases.
- `id` (text) and `coachid` (text) are free fields. The CSV import maps an "ID" column into `id` (`import.c:39`). The JudoWeight JSON flow also uses `id`.
- **The dialog for editing a competitor cuts `id` to 30 characters** (`competitors.c:1002`; trial run, every time). It saves the cut value also when something else was edited. Our UUID has 36 characters, so the export writes it in 26 (results-judoshiai-files.md `BR-RES-036`).
- The CSV import, the database and `competitors.json` copy `id` as it is, without changing case or characters (`import.c:146`, `db-competitors.c:318`, `write-results.c:145`; whole UUIDs in the trial run). Only last names are put in capitals.
- The messages of JudoWeight and of JudoShiai's own web page for editing competitors have room for 19 characters (`common/comm.h:409`). JudoWeight therefore can't find a competitor by our ID in either form; it saves only the weight and flags, so the ID stays. Saving on the web page cuts the ID (`httpd.c`, `set_competitor`). Both from the source, not tried. Whether Finnish competitions scan IDs with JudoWeight is Q171.
- There is no database UUID. If a competition uses more than one `.shi` (Q63), keys must include a source identifier.

### 4.2 Blue / white

`matches.blue` is competitor 1 (`comp1`) and `matches.white` is competitor 2 (`comp2`), but the names of the columns don't tell the colours. The setting "White first" does, and it is on by default: competitor 1 then wears **white** (trial run: JudoTimer showed competitor 1 on white). No JSON file gives the setting. In Finland contestant 1 wears white (Q165).

### 4.3 Scores and win codes

- `blue_score` / `white_score` are bit-packed: `(s>>16)&15` = ippon, `(s>>12)&15` = waza-ari, `(s>>8)&15` = yuko, `s&8` = hansoku-make, `s&7` = shidos (`matches.c:339–343`, `:3788`; JudoTimer `comm.c:89`). Confirmed in the test run: one waza-ari is stored as 4096, ippon as 65536. Hansoku-make sent over HTTP sets `8` on the loser and the ippon bit on the winner. Given from JudoTimer's menu it sets only the winner's ippon (trial run): the loser's score is 0, and the only mark is win code 10 if the operator chooses it. A third shido is 3 on the loser and an ippon on the winner. `get_win_code` (`print.c:2888`) reads waza-ari as `(s>>8)&15`, i.e. the yuko bits; this affects only JudoShiai's printed win codes, not the stored data. Judokisa decodes the stored bits.
- `blue_points` / `white_points`: a code for how the winner won, computed by JudoShiai when the result arrives (`matches.c:3477–3510`): **10** = ippon (also hansoku-make, fusen-gachi), **7** = waza-ari, **5** = yuko, **1** = decision (hantei) or fewer shidos, **11/11** = hikiwake. These are not standings points: for pool tables JudoShiai turns them into configurable values (`match-data.c`, `get_points_gint`; the Finnish default is **10, 1, 0 and 0**, so a yuko gives nothing; stored doubled in `properties.c`). In the trial run the same pool got another winner with 100, 10, 1 and 0. Test run: 10, 7 and 1 seen as expected. Two waza-ari sent as a score are stored as they come (score 8192, 7 points); JudoShiai does not turn them into ippon. `get_win_code` assumes 5 = waza-ari, which no longer matches.
- **JudoShiai stores the win code as sent and doesn't check it against the scores.** A result can say "hold ippon" with only a waza-ari score. Judokisa keeps the received values and flags such combinations for review rather than correcting them.
- `legend`: a win code, with bit `0x100` meaning golden score. Values (`common/common.h:14`): unknown, throw/hold/choke/armlock ippon, sogo-gachi, **hansoku-make**, **kiken-gachi**, throw/hold waza-ari, **decision (hantei)**, shido, **fusen-gachi**, ippon, waza-ari, waza-ari-awasete-ippon, yuko, golden-score variants, direct hansoku-make, double hansoku-make, **both no-show**.
- **Only the points tell whether a match counts** (trial run). A match that JudoShiai cancels afterwards keeps its score, time, date and win code, with points 0 and 0.
- `time`: match duration in seconds, as sent. The clock goes on in golden score, so it includes the regular time (3:00 and 0:35 gave 215). The regular time is `mtime` of the class in `categories.json`; it is 0 when JudoShiai doesn't recognise the age group from the class name, for example with a space (`T18 -57`) or "P13 avoin". A walkover entered without starting the clock has 0. `date`: **Unix time in seconds (UTC)** when the result was stored. A result sent again (JudoTimer, `/matchresult`) overwrites it; a correction in JudoShiai's own window changes score, points and win code but leaves `time` and `date` (source, not tested: `db-matches.c:1221`, `:1262`, `:1365`). Unplayed matches have 0 in every result field.
- Byes (trial run; Q60): the empty side has index **1**, which can be either side, or both in a match that isn't needed, and every result field is 0; the other competitor goes on without points. A bye can continue into the repechage. After a late disqualification a side can become 1 in a match that keeps its old score. 0 means "not known yet" (`judoshiai.h:200–209`, `drawing.c:2046`, `matches.c:560–572`).
- Win code numbers (`common/common.h:14`): 0 unknown, 1 throw ippon, 2 hold ippon, 3 choke ippon, 4 armlock ippon, 5 sogo-gachi, 6 hansoku-make, 7 kiken-gachi, 8 throw waza-ari, 9 hold waza-ari, 10 decision (yusei-gachi), 11 shido, 12 fusen-gachi, then the later additions. The user guide's legend table uses the same numbers 0–12. **The list operators choose from does not** (source, not tested): JudoTimer and JudoShiai's edit window store the position in another list (`common/common-utils.c:293`, `judotimer/stopwatch.c:686`, `matches.c:3799`): 0 `?`, 1 `(T)`, 2 `(H)`, 3 `(C)`, 4 `(L)`, 5 `TH`, 6 `HT`, 7 `TT`, 8 `HH`, 9 `FG`, 10 `HM`, 11 `/HM\`, 12 `KG`, 13 `/P\`, 14 `T`, 15 `H`, 16 `S`. Only 0–4 mean the same in both, so the win code alone is not reliable. The trial run confirmed the second list for 9 (`FG`), 10 (`HM`), 12 (`KG`) and 14 (`T`) in JudoTimer.
- `match_status` of a class: 0 not drawn, 51 finished, 55 unfought matches left (`match_status & 4`), 32 one competitor and no matches (trial run).

### 4.4 Placements

`results.json` competitors carry `pos` (test run: 1st, 2nd and 3rd of a four-person pool). Knock-outs share places: two 3rds, two 5ths, two 7ths (`write-results.c:609–655`). A single pool does not, unless two bronzes are set for pools (`:415–449`).

From the trial run:

- Order in a pool: wins, points, the mutual match. Three equal ones: score, then time, then weight. **A tie that stays open still gets places 1, 2 and 3**, and nothing in the files tells.
- **Withdrawal:** if the operator ticks "Hansoku-make" on the competitor, `flags & 2` is set in `competitors.json`, they get no place and, in a pool, their matches are not counted unless all of them were fought (the last from the source, `matches.c:471`). Without the tick, walkovers are ordinary wins and the one who left is placed.
- **Ticked after the class is over:** a pool keeps the other places with a gap (1, 2, 3, 5). In a bracket the winner's matches were cancelled, `match_status` went from 51 to 55, and the class lost all its placements.
- One competitor gets place 1 without matches. An unfinished or undrawn class is in `results.json` with no competitors; an undrawn one also has `numcomp` 0.

### 4.5 JudoShiai's GDPR filter

The published files skip a competitor when (`judoshiai/gdpr.c:67`):

- "Hide name" (`DO_NOT_SHOW`) is set, or
- they are younger than the configured competitor age, or
- their category's age is below the configured category age.

Data read from the files can therefore be missing young competitors. They are missing from `results.json` too, which leaves gaps in the places. A hidden category is missing from `results.json` only, its competitors from both. `matches.json` and `categories.json` are not filtered (trial run), so a match can point to a competitor who is missing from `competitors.json`. The JSON API and the database are not filtered.

### 4.6 Corrections and redraws (test run)

- Sending a result for a match that already has one **overwrites it in place**: same category and match number, new scores, points, time and `date`.
- The JSON API `draw` for a category that already has results **did nothing** and returned `{}`, without an error. Redraws of started categories therefore only happen through the GUI, if at all (Q66).

## 5. Integration options

| | A. JudoShiai's own SFTP upload | B. Judokisa uploader at the venue (recommended) | C. Add HTTPS upload to JudoShiai upstream |
|---|---|---|---|
| Venue setup | None beyond JudoShiai; enter SFTP details | Install and start a small app; paste a competition code | None, once released |
| Data | Public files only: no structured match results; GDPR filter applies | Everything: JSON API or the `.shi` read-only | Whatever we agree with the maintainers |
| Transport / auth | SFTP with a user/key per competition | HTTPS + competition credential (fits authorization.md "Results client") | HTTPS + credential |
| Judokisa side | An SFTP endpoint. AWS Transfer Family is billed per hour while enabled (order of 200 €/month if always on; verify), or a self-run server, which goes against "no servers to patch" | Ordinary API operations (ADR-0005 holds) | Same as B |
| "Connected" status | Last file only | Heartbeat | Depends |
| Our maintenance | Low | One small cross-platform desktop app (mostly Windows laptops) | Depends on upstream; GPL contribution |
| Risk | Missing results data; cost | Venue install friction; JudoShiai version drift in the SQL schema | Timeline outside our control |

B can also use the file mirror as an extra source: it can watch the results folder locally instead of opening the API. C can follow B later without changing Judokisa's API, if the upload format is designed as JudoShiai-neutral snapshots.

## 6. Decisions and open questions

See Q59–Q70 in the [open questions](../open-questions.md) and [decision log](../decision-log.md). The log also records the answers to Q20 and Q36.

**Decided (19.12.2026)**
- **Q61:** Judokisa accepts **HTTPS uploads only**; option A (JudoShiai's SFTP upload) is not used. Option B (venue uploader) or C (HTTPS upload added to JudoShiai) is chosen later. The results interface is designed so that both can use it.
- **Q62:** The first version exports a JudoShiai-importable CSV with the entry ID in JudoShiai's ID column.
- **Q64:** Match History is compatible with JudoShiai: no technique names; JudoShiai's enumerations (win code, golden score, scores, technique type) are stored as received. See domain-model.md section 7.

**Answered by the test run (19.12.2026):** Q59 (which files are rewritten when; sections 3.1 and 3.2) and most of Q60 (encoding; section 4.3). Byes were checked in the trial run of 26.12.2026.

**Still open:** Q60 (byes only), Q63 (several databases per competition), Q65 (which win codes records show separately), Q66 (redraws and corrections), Q68 (JudoShiai versions), Q69 (working with the JudoShiai maintainers). Answered since: Q67 (Judokisa's privacy rules apply), Q70 (the export follows `registration.view_all`).

## 7. Spec changes made from these findings

- requirements.md: scope, §3 Match History, §4.4 (JudoShiai export), §4.7 (HTTPS only), §4.17 (technique type), §6 JudoShiai
- domain-model.md: Match (entry link, scores, win code, golden score, duration, source key), Placement (entry link), JudoShiai enumerations table
- architecture.md, ADR-0005: JudoShiai cannot call HTTPS itself; a venue uploader or a JudoShiai upload calls the API
- sample-data.md, ux-brief.md: technique names replaced by technique type
- Test run (19.12.2026): sections 3.1, 3.2 and 4.3 corrected; `matches.json` is written after all; `/matchresult` has no authentication
- Still to do: `features/results-interface.md` and ADR-0006
