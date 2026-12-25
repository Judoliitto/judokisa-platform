# JudoShiai — change requests and bugs

| | |
|---|---|
| **Status** | Draft (working list for discussion with the JudoShiai contributors) |
| **Related** | [judoshiai-integration.md](judoshiai-integration.md), Q60, Q61, Q63, Q66, Q68, Q69 |
| **Sources** | JudoShiai source, git `2099621b`; local test run 19.12.2026 (made-up data from sample-data.md) |
| **Last updated** | 19.12.2026 |

A list of JudoShiai bugs and change requests to discuss with its contributors. They would make results delivery more robust for any online results service, not only Judokisa. Each item says how sure we are:

- **Observed**: seen in the test run.
- **Source**: read in the code, not yet seen running.
- **Suspected**: looks wrong, but may be intended. Ask before reporting it as a bug.

JudoShiai is GPL-3.0-or-later. These are requests and suggestions. Any code we contribute upstream is written for JudoShiai under its licence and never copied into Judokisa (AGENTS.md, Licences; Q69).

**Security items (JS-BUG-01, JS-BUG-02) should go to the maintainers privately first, not as public issues.**

IDs are stable: `JS-BUG-nn` for bugs, `JS-CR-nn` for change requests.

## 1. Bugs

| ID | Sure? | Problem | Evidence | Impact | Suggested fix |
|---|---|---|---|---|---|
| JS-BUG-01 | Observed | **The built-in web server has no access control.** `is_accepted()` always returns true. Without a password, anyone on the venue network can store match results (`GET /matchresult`) and run any SQL, including writes (`GET /sqlcmd?sql=…`) | `judoshiai/httpd.c:220–223`, `:1662`, `:1869`; test run: a result stored via `/matchresult`, `/sqlcmd` answered without credentials | Anyone on the venue Wi-Fi can change results or wipe the database | Restore the IP allow-list or require the web password on every write and SQL endpoint. Make `/sqlcmd` read-only (open the database with `SQLITE_OPEN_READONLY` or allow `SELECT` only), or off by default |
| JS-BUG-02 | Observed | **The JSON API `sql` op can write to the database.** With no web password set (the default), any client can insert, update or delete | `judoshiai/comm.c:429`, `db-table.c:170` (`sqlite3_open` read-write, `sqlite3_get_table` runs any statement); test run: inserted and deleted a test row | Same as JS-BUG-01 | Run the `sql` op on a read-only connection |
| JS-BUG-03 | Source | **The web password is checked as a CRC32.** Many passwords share a checksum, so one is easy to find, and the password travels in clear text over HTTP | `judoshiai/comm.c:390` | Weak protection even when a password is set | Compare a proper hash (or the password itself in constant time); prefer the HTTPS port |
| JS-BUG-04 | Source | **Waza-ari wins get no win code on SVG sheets.** `get_win_code` has no case for 7 points (waza-ari), which is what `matches.c` stores; it expects 5. It also reads waza-ari from the yuko bits (`(s>>8)&15`) | `judoshiai/print.c:2888–2927` vs `matches.c:3477–3480`; used by `svg.c:703` | Missing or wrong win codes on printed SVG sheets | Use 7 for waza-ari and `(s>>12)&15` for the waza-ari count |
| JS-BUG-05 | Observed | **The JSON API `draw` fails silently.** Drawing a category that already has results returns `{}`, the same as a success, and does nothing | Test run | A script or client can't tell that the draw was refused | Return an error object with a reason |
| JS-BUG-06 | Observed once | **Categories created through the JSON API weren't saved.** After adding competitors with `setcomp`, their categories appeared in the GUI but not in the `categories` table, so tatami assignments were lost on restart. "Create Categories" fixed it only after the categories were removed and created again | Test run; not yet reproduced or traced in the source | Lost category settings after a restart | Reproduce first; then create the `categories` row when `setcomp` makes a new category |
| JS-BUG-07 | Suspected | **The win code isn't checked against the scores.** A result can say "hold ippon" with only a waza-ari score; it is stored and printed as sent | Test run (`/matchresult`); `matches.c:3519` | Contradictory results in the output | Check or warn on obvious contradictions (ippon win code without an ippon score) |
| JS-BUG-08 | Suspected | **Two waza-ari sent as a score stay a waza-ari.** Score `0x2000` is stored with 7 points, not as waza-ari-awasete-ippon (10). JudoTimer probably sets the ippon bit itself, so this may only affect other clients | Test run; `matches.c:3477–3480` | Wrong points for clients other than JudoTimer | Ask whether it is intended; if not, treat 2 waza-ari as ippon in `matches.c` |
| JS-BUG-09 | Suspected | **`/matchresult` calls the duration `min`, but the value is seconds** | `httpd.c:1679–1681`; test run (95 stored as 1:35) | Confusing for client writers | Document it, or accept a clearly named parameter |

## 2. Change requests

Priority for Judokisa: **Must** = needed for reliable online results; **Should** = makes it clearly better; **Could** = nice to have.

| ID | Priority | Request | Why | Judokisa link |
|---|---|---|---|---|
| JS-CR-01 | Must | **HTTPS upload.** Send JSON snapshots (competition, categories, competitors, matches, standings) to a configured HTTPS URL with a token, retrying after outages. Keep it service-neutral so any results site can use it | JudoShiai can only upload by FTP/SFTP today; HTTPS is easier to secure and host | Q61 option C |
| JS-CR-02 | Must | **Live match results in the results folder.** With Automatic Web Page Update on, rewrite `matches.json` after each result, not only on Print All with statistics | Live, results are only in the database; the files have the order and progress, not scores or win codes | Q59; removes the need to read the database |
| JS-CR-03 | Must | **Live standings.** Rewrite `results.json` when a category finishes, or when its positions change | Today standings come only from Print All, which operators may forget | Q59 |
| JS-CR-04 | Must | **Fix the access control** (JS-BUG-01, JS-BUG-02), with writes off unless a password is set | Results must not be changeable from the venue Wi-Fi | Results integrity |
| JS-CR-05 | Should | **Competitor `id` in `results.json` and `matches.json`.** Today `results.json` has only the competitor index; the `id` is only in `competitors.json` | Lets results sites link standings to entries directly | Q62 |
| JS-CR-06 | Should | **A database identifier and JudoShiai version in `info.json`.** A UUID created with the database, plus the program version | Tells apart several databases for one competition and lets readers handle format changes | Q63, Q68 |
| JS-CR-07 | Should | **A heartbeat.** A small `status.json` rewritten every minute or so with the time and the count of results | Lets the site show "connected" and spot a stopped laptop | §4.7 upload status |
| JS-CR-08 | Should | **A draw counter per category.** Increase it on every redraw and include it with the matches | Lets readers replace a redrawn category's matches safely; match numbers repeat across draws | Q66 |
| JS-CR-09 | Should | **Mark byes explicitly** in `matches.json` | Readers don't have to infer them from an empty competitor | Q60 |
| JS-CR-10 | Should | **Say when competitors are hidden.** Each file says whether the GDPR filter hid competitors (a count, no names) | Lets readers tell "missing" from "hidden on purpose" | Q67 |
| JS-CR-11 | Could | **Document the JSON files and JSON API** (fields, encodings, when each file is written) | Integrations today rely on reading the source | All |
| JS-CR-12 | Could | **Timezone-aware dates.** Keep Unix time but say so in the docs; add the competition's timezone to `info.json` | Avoids guessing | Q60 |

## 3. Notes for the discussion

- **Displayed points come from configuration.** The stored points are internal codes (10 ippon, 7 waza-ari, 5 yuko, 1 decision, 11 hikiwake). They are not the points of the competition rules (100, 10, 1). The printed pages show configurable values: in the test run a waza-ari win printed as "10" and a decision as "0 – 0". Results sites should read how a match was won from the stored codes, show neither number as points, and work out standings points from the competition rules.
- **Questions to ask:** Is JS-BUG-08 intended? Was the IP allow-list in `is_accepted()` turned off on purpose? Would they take an HTTPS upload (JS-CR-01), and in what format? Which versions are in use in Finland (Q68)?
- **Order of asks:** security first (JS-CR-04), then the live files (JS-CR-02, JS-CR-03). Those alone would let a venue uploader (Q61 option B) read files instead of the database.
