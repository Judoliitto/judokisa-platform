# JudoShiai integration — research findings

| | |
|---|---|
| **Status** | Draft (research note, input for ADR-0006 and `features/results-interface.md`) |
| **Requirements** | [§4.7](../../requirements.md#47-results--video-streaming), [§6 JudoShiai](../../requirements.md#judoshiai-competition-management-software), Q20, Q31, Q34, Q36 |
| **Sources** | JudoShiai user guide v4.3 (<https://www.judoshiai.org/doku.php?id=judoshiai-en:judoshiai-en>, page dated 27.12.2024); JudoShiai source, git `2099621b` |
| **Last updated** | 19.12.2026 |

JudoShiai is GPL-3.0-or-later. This note describes its file formats and interfaces as observed facts. No JudoShiai code may be copied into Judokisa (AGENTS.md, Licences).

Source references are `path:line` in the JudoShiai repository.

## 1. Summary

1. **JudoShiai cannot push to an HTTPS API.** Its only built-in way to send data off the venue is **"Results → Copy to Server"**, which uses **FTP or SFTP** to mirror the results folder.
2. **The mirror is near real-time.** It checks the folder about every 2 seconds and uploads changed files, sending `next*` files first.
3. **The mirrored files have gaps.** They include JSON snapshots, but **not structured match-by-match results** (score, win type). Those exist only in the SQLite database (`.shi`) and through JudoShiai's local web API.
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
| A5 | Data received: match results including winning score | **Not in the files.** `matches.json` exists in the code but is never written. Results are in the `.shi` `matches` table (scores, points, win code, time) and reachable through JSON API `op:"sql"` | `db-matches.c:2313` (unused), `comm.c:429` |
| A6 | Data received: final standings | **Yes, but only when "Print All" runs** (or competitors are edited / categories drawn with auto-update on). `results.json` has positions per category. Positions are also stored in `categories.pos1..pos8` | `write-results.c:1550`, `:609–655`; `competitors.c:490` |
| A7 | `Match.source_key` = JudoShiai's own match ID (domain-model.md) | **No single ID.** A match is identified by `(category index, match number)`, unique within one `.shi` database. Redrawing a category recreates its matches with the same numbers | `db.c:125` `UNIQUE("category","number")` |
| A8 | Contestants are linked to Person by name + club (domain-model.md) | **Can be exact.** Competitors have a free-text `id` (CSV import column "ID") that comes back out in `results.json` / `competitors.json` | `import.c:39`, `write-results.c:143` |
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
- What gets rewritten and when (from the source; to be confirmed by running JudoShiai, see Q59):

| File | Content | Rewritten |
|---|---|---|
| `info.json` | `{name, date, place}` | Print All |
| `categories.json` | `{categories:[{ix, category, tatami, group, match_status, flags, mtime, mul, matches:[{tatami, matches, matched}]}]}` | Print All, category view refresh |
| `competitors.json` | `[{ix, id, coachid, pos, flags, last, first, club, country, category, belt, …coach info}]` | Print All, competitor edits/draws with auto-update |
| `results.json` | `[{category, numcomp, clubtext, nameord, competitors:[…competitor + position]}]` | Print All, competitor edits/draws with auto-update |
| `nextmatches.json` | `[{tatami, matches:[{num:0 = previous winner, cat, first1, last1, club1}, {num:1.., cat, first1, last1, club1, first2, last2, club2}]}]` | About 1 s after the match order changes |
| `medals.json`, `statistics.json` | Medal table, statistics | Print All with "Create Statistics" |
| `<hex(category)>.svg/.png/.pdf` | Bracket or pool sheet image | When a result is entered (the category being worked on) |
| `*.html`, `style.css`, `*.js` | Static web results | Print All / auto-update |

- JudoShiai's own Flutter results app (`flutter/results/lib/utils.dart:227–449`) polls these JSON files about once a second. This confirms they are the intended live feed.

### 3.2 Built-in web server and JSON API (LAN only)

- HTTP on port 8088, HTTPS on 8800 (guide, Communication → Protocol). `POST /json` or `/api` with a JSON body `{op, pw?, …}` (`comm.c:381`):

| `op` | Input | Output |
|---|---|---|
| `categories` | — | `[{index, category, tatami, group, system, numcomp, table, wishsys, status, count, matchedcnt, sysdescr}]` |
| `matches` | `tatami` | Next matches on that tatami: `[{category, number, comp1:{last, first, club, country}, comp2:{…}}]` |
| `getcomp` | `ix` | `{index, last, first, club, country, regcat, cat, weight, ecat?}` |
| `sql` | `cmd` | Any SQL result as an array of string arrays (first row = column names) |
| `setcomp`, `setweight`, `draw`, `movcat`, `validate`, `accrcard`, `lang` | | Write and admin operations; not for us |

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
- There is no database UUID. If a competition uses more than one `.shi` (Q63), keys must include a source identifier.

### 4.2 Blue / white

`matches.blue` is competitor 1 (`comp1`) and `matches.white` is competitor 2 (`comp2`). Our sample data lists white first, so the mapping must be explicit.

### 4.3 Scores and win codes

- `blue_score` / `white_score` are bit-packed: `(s>>16)&15` = ippon, `(s>>12)&15` = waza-ari, `(s>>8)&15` = yuko, `s&8` = hansoku-make, `s&7` = shidos (`matches.c:339–343`, `:3788`). **Inconsistency:** `get_win_code` reads waza-ari as `(s>>8)&15` (`print.c:2888`). This must be checked against real data (Q60).
- `blue_points` / `white_points`: the winner's points. `get_win_code` treats 10 as ippon / waza-ari-awasete-ippon, 5 as waza-ari, 1 as decision, and 0 + shido as shido (`print.c:2903–2927`).
- `legend`: a win code, with bit `0x100` meaning golden score. Values (`common/common.h:14`): unknown, throw/hold/choke/armlock ippon, sogo-gachi, **hansoku-make**, **kiken-gachi**, throw/hold waza-ari, **decision (hantei)**, shido, **fusen-gachi**, ippon, waza-ari, waza-ari-awasete-ippon, yuko, golden-score variants, direct hansoku-make, double hansoku-make, **both no-show**.
- `time`: match duration in seconds. `date`: stored per match, format not yet verified (Q60).
- Byes: a match with one empty competitor. Detection rule to be confirmed (Q60).

### 4.4 Placements

`results.json` competitors carry `pos`. Ties are shared: two 3rds, two 5ths, two 7ths (`write-results.c:609–655`).

### 4.5 JudoShiai's GDPR filter

The published files skip a competitor when (`judoshiai/gdpr.c:67`):

- "Hide name" (`DO_NOT_SHOW`) is set, or
- they are younger than the configured competitor age, or
- their category's age is below the configured category age.

Data read from the files can therefore be missing young competitors. The JSON API and the database are not filtered.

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

Recorded in [open-questions.md](../../open-questions.md) as Q59–Q70; Q20 and Q36 are answered.

**Decided (19.12.2026)**
- **Q61:** Judokisa accepts **HTTPS uploads only**; option A (JudoShiai's SFTP upload) is not used. Option B (venue uploader) or C (HTTPS upload added to JudoShiai) is chosen later. The results interface is designed so that both can use it.
- **Q62:** The first version exports a JudoShiai-importable CSV with the entry ID in JudoShiai's ID column.
- **Q64:** Match History is compatible with JudoShiai: no technique names; JudoShiai's enumerations (win code, golden score, scores, technique type) are stored as received. See domain-model.md section 7.

**Still open:** Q59 (which files are rewritten when), Q60 (encoding), Q63 (several databases per competition), Q65 (which win codes records show separately), Q66 (redraws and corrections), Q67 (whose privacy rule applies), Q68 (JudoShiai versions), Q69 (working with the JudoShiai maintainers), Q70 (who may download the export).

## 7. Spec changes made from these findings

- requirements.md: scope, §3 Match History, §4.4 (JudoShiai export), §4.7 (HTTPS only), §4.17 (technique type), §6 JudoShiai
- domain-model.md: Match (entry link, scores, win code, golden score, duration, source key), Placement (entry link), JudoShiai enumerations table
- architecture.md, ADR-0005: JudoShiai cannot call HTTPS itself; a venue uploader or a JudoShiai upload calls the API
- sample-data.md, ux-brief.md: technique names replaced by technique type
- Still to do: `features/results-interface.md` and ADR-0006
