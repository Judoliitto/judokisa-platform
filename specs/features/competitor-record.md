# Competitor record

| | |
|---|---|
| **Status** | Draft |
| **Area code** | `REC` |
| **Requirements** | [§4.17](../requirements/4.17-competitor-record.md), [§3 Person](../requirements/3-core-entities.md#person) (profile picture), [§3 Match History](../requirements/3-core-entities.md#match-history), [§2.6](../requirements/2-roles-and-permissions.md#26-acting-on-behalf-of-others-delegations) |
| **UX flows** | F9 steps 1–2; mockup [design/competitor-pages-mockup.html](../design/competitor-pages-mockup.html) |
| **Depends on** | [domain-model.md](../domain-model.md) §3, §7, [authorization.md](../authorization.md) §6–§8, §10, [privacy-and-data.md](../privacy-and-data.md) §5.2, §11, [api/conventions.md](../api/conventions.md) §10, [features/identity-accounts.md](identity-accounts.md), [features/registration.md](registration.md) |
| **Last updated** | 27.12.2026 |

## 1. Goal

Show an athlete's judo career in one place. Everyone sees the achievements on a public competitor page. The athlete and those who act for them also see losses and every match.

## 2. Scope

**In scope** (proposed for slice 6; every AC in this spec is in it)
- Public competitor page at `/kilpailijat/<personId>`
- Private record at `/omat/historia` and `/omat/henkilot/<personId>/historia`
- Ready-made avatars: a judo gi or one of four characters, with the belt of the person's grade
- Hiding and showing the public page
- Competitor search in Haku, and linked names in a competition's public competitor list
- The rules for counting competitions, podiums, wins and losses

**Not covered yet.** The requirements stay; a later slice adds them to this spec or another.
- Where results come from: `features/results-interface.md` (slice 7)
- Uploaded photos, picture reports and picture removal (§3, `BR-ID-026`)
- Head-to-head, season and category filters (§4.17)
- Kata and team results (§4.17 shows them separately)
- Reporting a wrong or missing result (§4.17)
- Following competitors and the match list (§4.18, Q113)
- Results from the current system: `features/migration.md`
- Coaches and trusted helpers in the private record (`BR-REC-006`): their links give no rights until they are built (Q135, delivery-plan.md). Until then the page does not name coaches among those who see it
- Merged persons: a merged person's page redirects to the kept person's (domain-model.md §3). Built with merging

## 3. Data

Match, Placement and Person are defined in domain-model.md. This feature only reads Match and Placement.

| Entity | Field / derived value | Notes |
|---|---|---|
| Person | `profile_picture_key` *(new column)* | `avatar:gi`, `avatar:short-hair`, `avatar:ponytail`, `avatar:fox`, `avatar:bear`, or null for initials. The belt is not stored: it comes from `judo_grade` when read (`BR-REC-022`) |
| Person | `public_page_visible` *(new column)* | Null reads as visible, so existing rows need no update |
| Match | *new table* | domain-model.md §7. The source and `round` may be null: seeded matches have no source, and a source may give no round |
| Placement | *new table* | domain-model.md §7 |
| PersonRecordSummary | *not built* | The figures are calculated when read. Add the cached table only if that is too slow |

**Indexes:** Match by each contestant's person ID, Placement by person ID.

**Terms used in the rules:**
- **Counted match:** defined in `BR-REC-013`.
- **Competitor:** a person with an individual entry in status `registered` in a competition that is `published` or `completed`, or with a counted match or a placement in an individual category of such a competition linked to them.

**Seed:** sample-data.md §6 lists Aino's full record: her totals, her seven competitions, all 23 matches and the Person records of the three opponents linked to their results. The seed holds them, and the totals in §6.1, §6.2 and §6.4 must hold.

**What the rules read:** the shown results of a competition (results-interface.md `BR-RES-027`), or its seeded ones while it has none: the winner, the scores, the win reason and the technique type (domain-model.md §7). One record is read at one moment, so it never mixes old and new results (`BR-RES-024`). A class of the results that matches no category is in the record under the name received, without a weight class (`BR-RES-022`).

## 4. API

| operationId | Method and path | Permission action | Public API (§4.19)? | Notes |
|---|---|---|---|---|
| `getCompetitorPage` | `GET /competitors/{personId}` | `competitor_page.view_public` | Public read | The public page. `x-cache: public-live` (`BR-REC-008`) |
| `searchCompetitors` | `POST /competitors/search` | `competitor_page.view_public` | With a key (`BR-API-015`) | Body `q`. No sign-in needed. At most 20 results |
| `searchCompetitions` | `POST /competitions/search` | `competition.view_public` | No | Body `q`. For Haku, in place of `listCompetitions` with `q` in the address (`BR-REC-011`) |
| `getCompetitorRecord` | `GET /persons/{personId}/record` | `competitor_record.view_full` | No | The private record in one document: summary, competitions, matches, and whether the public page is visible (`publicPage`: `visible`, `hidden`, or `none` for someone who isn't a competitor, who gets no link). `x-cache: private` |

Changed operations, defined in other specs:
- `updatePerson` takes `avatar` (`gi`, `short-hair`, `ponytail`, `fox`, `bear`, or null for initials) and `publicPageVisible`. `getPerson` returns both, with their `fieldRights`.
- Every answer that shows a person's avatar, also `getPerson`, `getCompetitorPage`, `searchCompetitors` and `getCompetitorRecord`, gives its name and the belt colour, `avatarBelt`, worked out by the backend. `getCompetitorPage` and `searchCompetitors` don't give the grade, and without an avatar they give no belt colour.
- `listPublicCompetitors` gives a participant `publicPageId`, the person ID, only when the name is to be linked (`BR-REC-012`).

Added to `api/openapi.yaml` by the issues that build them.

## 5. UI states

| Screen | State | What the user sees | Flow |
|---|---|---|---|
| Public page | Normal | Avatar, name, club; number of competitions, 1st, 2nd and 3rd places; "Voitot pistein"; competitions newest first with placement. A competition links to the class's results when they are published (`BR-REC-023`) | F9 |
| Public page | No results yet | Avatar, name, club and "Ei vielä tuloksia." | F9 |
| Public page | Hidden, unknown, erased or not a competitor | The ordinary "Sivua ei löytynyt" page, also for those who can act for the person | F9 |
| Private record | Normal | Who sees this page, and that the matches are public in the results of a competition (`BR-RES-003`); summary with wins, losses and win percentage; tabs Kilpailut (with W–L) and Ottelut (`?nakyma=ottelut`); competitions link to the class's results as on the public page (`BR-REC-023`); link to the public page | F9 |
| Private record | Another person's | The same, with "Toimit henkilön Aino Koskinen puolesta" | F9 |
| Private record | Public page hidden | "Julkinen sivusi on piilotettu" with a link to the setting, in place of the link to the page | F9 |
| Private record | No results yet | "Ei vielä tuloksia." No zero percentage | F9 |
| Private record | Match data missing | "Tietoja ei saatavilla" for a missing score. A missing round or technique type is left out. "Ei voittajaa" for a match that neither won | F9 |
| Private record | No access | "Sivua ei löytynyt" | F9 |
| Profile | Avatar | Six choices, each with a text label: initials, judo gi, two judoka, fox and bear. All are shown with the person's own belt, and a text says that the belt follows the grade. For someone who may not change it, the picture and the reason | F9 |
| Profile | Visibility | A switch and what hiding does: no page, no search result, no link; the name stays in competitor lists and results | F9 |
| Haku | Results | One field; competitors (avatar, name, club) and competitions as separate groups | F9 |
| Haku | Too many or none | "Tarkenna hakua" after the first 20; "Ei kilpailijoita haulla …" | F9 |
| Competitor list | Name | A link, or plain text with nothing to explain why | F1 |

## 6. Business rules

### Public page

| ID | Rule | Source |
|---|---|---|
| `BR-REC-001` | The public page shows avatar, name, clubs with a confirmed membership, number of competitions, number of 1st, 2nd and 3rd places, wins by winning score over the whole career, and the competition history: date, competition, category, weight class, club at the time, placement and the way to the class's results (`BR-REC-023`) | §4.17 |
| `BR-REC-002` | Losses are private. The page and its API answer contain no losses, win percentage, match count, matches, opponents or wins per competition, and no field that says such data was left out | §4.17, Q32, Markus 25.12.2026 |
| `BR-REC-003` | The page exists only for a competitor (section 3) whose page is visible and who isn't erased. In every other case the answer is the same 404 as for an unknown ID | §4.17, Q155, `BR-AUTH-015` |
| `BR-REC-004` | The page is not indexed: it answers `X-Robots-Tag: noindex` and is in no sitemap | Q52, `BR-PRV-014` |

### Private record

| ID | Rule | Source |
|---|---|---|
| `BR-REC-005` | The private record shows everything on the public page, and also wins, losses, win percentage, wins and losses per competition, and every counted match: date, competition, opponent's name and club, win or loss, winning score, and the round and technique type where the data has them | §4.17 |
| `BR-REC-006` | It is shown to those covered by `competitor_record.view_full`: the athlete, their guardians, coaches and trusted helpers, Club Representatives of a club where they have a confirmed membership and that they haven't blocked, and Administrators. Everyone else who is signed in gets 404. Access is checked on every request, so it ends with the relationship; a guardian's ends at 00:00 Finnish time on the 18th birthday | §4.17, Q33, authorization.md §6, hard rule 4 |

### Avatar and visibility

| ID | Rule | Source |
|---|---|---|
| `BR-REC-007` | A person's picture is initials until one of the five avatars is chosen: the judo gi, the judoka with short hair, the judoka with a ponytail, the fox or the bear. The belt can't be chosen (`BR-REC-022`). The avatar is shown on their Omat greeting, the profile, both record pages and in search | §3 Person; Markus, 25.12.2026 |
| `BR-REC-022` | The avatar's belt has the colour of the person's current grade: 6th kyu white, 5th yellow, 4th orange, 3rd green, 2nd blue, 1st brown, and every dan grade black. Without a grade it is white. When the grade changes, every new answer shows the new belt. The choice of avatar never changes the grade | §3 Person, Q153, Q156 |
| `BR-REC-008` | Hiding takes effect at once in every new answer. The public page uses the cache class `public-live` (5 seconds, no stale copies), both as a page and in the API, so a hidden page is gone within 10 seconds. A link in a competitor list may stay for up to 6 minutes (`public-slow`) and then leads to the 404 page | §4.17, api/conventions.md §10 |
| `BR-REC-009` | The page is visible by default. While hidden it answers 404 to everyone, including those who can act for the person, because public answers are the same for every caller (`BR-API-007`). They see the same information, and that the page is hidden, in the private record | §4.17, Q32 |
| `BR-REC-010` | The avatar and the visibility are changed by the person if 13 or older, a guardian, a trusted helper or an Administrator. For a child under 13 only a guardian or an Administrator changes them, even if the child has a login. Someone aged 13–17 and their guardians can each change them, and the latest change applies. Age is by exact date of birth; without one, the person counts as under 13 | §3 Person, §4.17, `BR-ID-026`, Q154 |

### Search and links

| ID | Rule | Source |
|---|---|---|
| `BR-REC-011` | Competitor search finds only persons who have a public page (`BR-REC-003`). Every word of the search, at least 3 characters in all, must start one of the person's first or last names; upper and lower case are equal. It returns at most 20 persons in alphabetical order with name, clubs, avatar and page, and says if there were more, without a number. What is typed in Haku is never in an address or a log, also when it searches competitions | §4.17, api/conventions.md §8 |
| `BR-REC-012` | In a competition's public competitor list, an individual competitor's name links to their page if they have one. Otherwise the name is plain text and the answer has no `publicPageId`. It gives no reason | §4.17 |

### Counting

| ID | Rule | Source |
|---|---|---|
| `BR-REC-013` | A **counted match** is a finished match with two contestants in an individual category of a `published` or `completed` competition, linked to the person. Byes, scheduled and unfinished matches, and kata and team categories are not counted | §4.17, Q31 (working assumption) |
| `BR-REC-014` | The winner is the one that the results give. A walkover is a win for one and a loss for the other. A disqualification is a loss; if both are disqualified, both lose. A walkover that doesn't tell who won is listed without a win or loss, as is any match with no winner for another reason | §4.17, Q31 (working assumption) |
| `BR-REC-015` | The scores decide the winning score, in this order: the loser has hansoku-make, also by a third shido, or the match was won by walkover: **other**; the winner has an ippon or two waza-ari: **ippon**; more waza-ari than the loser: **waza-ari**; more yuko: **yuko**; otherwise **other**. Without score data it is **not available**. The win reason adds the walkover, a hansoku-make that isn't marked in the scores, and the reason for "other". Results pages use the same code (`BR-RES-012`) | §4.17, Q34, Q65 (working assumptions) |
| `BR-REC-016` | Wins by winning score add up to all wins. "Not available" is a group of its own, shown only when it isn't zero | §4.17 |
| `BR-REC-017` | Win percentage is wins / (wins + losses), rounded to a whole number, halves up. With no wins or losses there is no percentage: the API gives null and the page "–" | §4.17 |
| `BR-REC-018` | The number of competitions is the number of different competitions where the person has a placement or a counted match. Two categories in one competition are two rows in the history but one competition | §4.17 |
| `BR-REC-019` | An entry in status `registered` in a completed competition that has no results at all is in the history without a placement and isn't counted. If the competition has results but none for the person, they didn't compete and it isn't in the history. Withdrawn, removed and waitlisted entries never add a row | §4.17 |
| `BR-REC-020` | A podium place is a placement of 1, 2 or 3 as received. Both of two shared 3rd places count | §4.17 |
| `BR-REC-021` | Only results linked to the person are used. An opponent is shown with the name and club received. The name links to the opponent's public page if they have one; an opponent who is unlinked, hidden or erased is plain text, with nothing to tell these apart | §4.17, Q13 |

### Way to the class results

| ID | Rule | Source |
|---|---|---|
| `BR-REC-023` | On both record pages, a row whose class is in the competition's published results (`BR-RES-001`) links to the class page: the competition's name is the link, on the private record also above the matches. A row without such a class, such as a completed competition without results or a seeded result, has no link, and the answers give `classKey` null. Where the results have several classes for one category and weight class, each class is its own row with its own placement, wins and losses. The link collects no matches on the competitor page (`BR-RES-007`) | §4.17, `BR-RES-001`, issue #713 |

## 7. Acceptance criteria

All are proposed for slice 6. People from [sample-data.md](../sample-data.md); "today" is 22.11.2026 unless stated. Aino's results are those of sample-data.md §6.

### `AC-REC-001` — Public page shows the achievements

Verifies: `BR-REC-001`, `BR-REC-016`

```gherkin
Given Aino Koskinen's page is visible
When a visitor who is not signed in opens it
Then they see her avatar, her name and Seinäjoen JS
And 7 competitions, two 1st, two 2nd and two 3rd places
And wins by score: Ippon 9, Waza-ari 7, Yuko 0, Other 1, and no "not available" group
And Savon Judo 2026, T18 -57, with place 1 as the first of 7 rows
```

### `AC-REC-002` — Nothing about losses is public

Verifies: `BR-REC-002`

```gherkin
Given Aino has 17 wins and 6 losses
When a visitor, and Aino herself while signed in, request her public page from the API
Then both get the same body
And it has only the fields of BR-REC-001: no losses, win percentage, match count, matches, opponents or wins per competition
And neither the page nor its source mentions that anything was left out
```

### `AC-REC-003` — No page looks the same whatever the reason

Verifies: `BR-REC-003`

```gherkin
Given Aino's page is hidden, Lauri Peltonen has been erased, and Sanna Lehtinen has never been entered in a competition
When a visitor opens the page of each of them and of an ID that does not exist
Then all four answers are 404 with the same body and headers, apart from the request ID
```

### `AC-REC-004` — Private record shows the whole career

Verifies: `BR-REC-005`

```gherkin
When Aino opens /omat/historia
Then the summary shows 7 competitions, 17 wins, 6 losses and 74 %
And Espoon Kevätjudo 2026 shows place 3 and 2–1
And Ottelut lists 23 matches, among them a loss by Ippon to Ronja Saarinen (JS Sakura, Kuopio) on 14.3.2026
And the win over Emilia Granholm on 9.3.2024 shows no technique type
```

### `AC-REC-005` — Only those with a right see the private record

Verifies: `BR-REC-006`

```gherkin
Given Tiina Koskinen's guardian request for Aino is pending
When Tiina, and Mikko Rantanen of Tampereen Judo, request Aino's record
Then both get the same 404 as for an ID that does not exist
And a visitor who is not signed in gets 401
When Aino approves Tiina's request
Then Tiina sees the record at /omat/henkilot/<Aino's ID>/historia
When Tiina's request had been rejected instead
Then she still gets 404
And a Club Representative of Seinäjoen JS sees the record until Aino blocks the club
```

### `AC-REC-006` — A guardian's access ends on the 18th birthday

Verifies: `BR-REC-006`

```gherkin
Given Kasper Ojala was born on 9.3.2009 and Marjut Sorsa is his guardian
When Marjut requests his record on 8.3.2027 at 23:59 Finnish time
Then she sees it
When she requests it on 9.3.2027 at 00:00, before the nightly job has run
Then the answer is 404
And Kasper still sees it
```

### `AC-REC-007` — Choosing an avatar

Verifies: `BR-REC-007`, `BR-REC-022`

```gherkin
Given Iida Lehtinen (14, 3rd kyu) shows initials
When she opens the avatar choice
Then it offers initials, the judo gi, the two judoka, the fox and the bear, each with a green belt and no other belt
When she chooses the fox
Then her Omat greeting, profile, private record, public page and search result show the fox with a green belt
When her grade is changed to 2nd kyu
Then the same places show the fox with a blue belt, without a new choice
When her grade is removed
Then the belt is white
When she chooses initials
Then the initials are back
And an unknown avatar name, or one with a belt colour, is refused with 422
```

### `AC-REC-008` — Under 13 only a guardian changes avatar and visibility

Verifies: `BR-REC-010`

```gherkin
Given Eetu Lehtinen (9) has been given his own login
When he sends a change of avatar or of visibility
Then the answer is 403 and nothing is saved
And his profile shows both settings with the reason why he can't change them
When Sanna, his guardian, sends the same change
Then it is saved
And Mikko Rantanen, a Club Representative without a guardian link, can change neither for Saga Berg (13), a member of his club
```

### `AC-REC-009` — Hiding and showing the page

Verifies: `BR-REC-009`, `BR-REC-010`

```gherkin
Given Iida (14) is in the competitor list of Lahden Marraskuun Judo 2026 and her page is visible
When Sanna, her guardian, hides it
Then the page answers 404 to visitors, to Iida and to Sanna
And search does not find Iida, and her name in the list is not a link
And Iida and Sanna still see her private record, which says the public page is hidden
When Iida shows it again
Then the page, the search result and the link are back
```

### `AC-REC-010` — Short cache and no indexing

Verifies: `BR-REC-004`, `BR-REC-008`

```gherkin
When a visitor opens Aino's page and requests it from the API
Then both answers have "Cache-Control: public, max-age=5" without "stale-while-revalidate"
And the page has "X-Robots-Tag: noindex"
When Aino hides the page
Then the next answer from the origin is 404 with "private, no-store"
```

### `AC-REC-011` — Searching for a competitor

Verifies: `BR-REC-011`

```gherkin
Given Aino's page is visible, Iida's is hidden, and Tiina Koskinen has never competed
When a visitor searches Haku for "koski ai"
Then they find Aino Koskinen, Seinäjoen JS, with her avatar and a link to her page
And "Koskinen" does not find Tiina, and "Iida" does not find Iida Lehtinen
And the search text is not in the page address, an API address or a log line
And a search with 2 characters is refused with 422
When more than 20 competitors match
Then 20 are shown with the advice to narrow the search
```

### `AC-REC-012` — Names in the competitor list link to visible pages

Verifies: `BR-REC-012`

```gherkin
Given Iida's page is visible and she is in the competitor list of Lahden Marraskuun Judo 2026
When a visitor opens the list
Then her name links to /kilpailijat/<Iida's ID>
When her page is hidden and the cached list has expired
Then her name is plain text
And her item in the API answer has no publicPageId and nothing else about it has changed
```

### `AC-REC-013` — Byes, walkovers, disqualifications and win percentage

Verifies: `BR-REC-013`, `BR-REC-014`, `BR-REC-017`

```gherkin
Given Lauri Peltonen has only these results: a bye, a scheduled match, a match without a winner, a win by walkover, a loss by walkover and a loss by hansoku-make
When his record is calculated
Then he has 1 win, 2 losses and 33 %
And a match where both were disqualified adds one loss to each
And with only the bye he has 0 wins, 0 losses and no percentage
```

### `AC-REC-014` — Winning score comes from the scores

Verifies: `BR-REC-015`, `BR-REC-016`

```gherkin
Given Lauri Peltonen has won seven matches:
  | his score  | opponent's score | won by     |
  | ippon      | waza-ari         | throw      |
  | 2 waza-ari | -                | none       |
  | waza-ari   | yuko             | decision   |
  | yuko       | -                | none       |
  | -          | hansoku-make     | none       |
  | ippon      | -                | walkover   |
  | no data    | no data          | none       |
When his record is calculated
Then wins by score are Ippon 2, Waza-ari 1, Yuko 1, Other 2, Not available 1
And only the first match has a technique type, throw
And the walkover is shown as "other" with the reason walkover
```

### `AC-REC-015` — Which competitions count

Verifies: `BR-REC-018`, `BR-REC-019`

```gherkin
Given Lauri Peltonen has placements in two categories of Savon Judo 2026
And a registered entry in a completed competition that has no results
And a registered entry in a completed competition that has results, but none for him
And a withdrawn entry in another completed competition
When his page is opened
Then it shows 1 competition
And the history has three rows: two for Savon Judo 2026, and the competition without results, with no placement
```

### `AC-REC-016` — Shared third place

Verifies: `BR-REC-020`

```gherkin
Given Aino Koskinen and Ronja Saarinen both have place 3 in the same category and weight class
When their pages are opened
Then the category adds one 3rd place to each of them
```

### `AC-REC-017` — Opponents link only to visible pages

Verifies: `BR-REC-021`

```gherkin
Given Ronja Saarinen's results are linked to her and her page is visible
And Milla Hyvönen's are linked but her page is hidden, and Pinja Kallio's are not linked to anyone
When Aino opens her matches
Then all three are shown with the name and club received
And only Ronja's name is a link
And in the API answer Milla's and Pinja's items have the same fields
```

### `AC-REC-018` — Kata and team results are left out

Verifies: `BR-REC-013`

```gherkin
Given Lauri Peltonen has a placement in a kata category, won matches in a team category, and no individual results or entries
When a visitor opens his public page
Then the answer is 404
And his private record shows "Ei vielä tuloksia."
```

## 8. Notifications

None.

## 9. Audit, privacy and logging

- **Audit log:** changes of avatar and visibility are written as other profile changes (`person_changed`), with who made them. Reading a record isn't audited.
- **The belt shows the grade:** on the public page and in search, an avatar tells roughly which grade the person has now, also for a child. Initials don't. The grade is already public in competitor lists, as it was at registration (Q130).
- **Stored personal data:** the avatar and the visibility setting. Erasure clears the avatar and hides the page (privacy-and-data.md §5.2); results stay with the name (Q13).
- **Never logged:** names and search texts. Logs and analytics use the route pattern, not the person ID in the address.
- **Privacy check before launch:** the page gathers a child's results in one place, which goes further than a name in a list. It belongs in the check of Q11 and Q130.
- **What stays visible:** a placement can itself tell that someone lost, and a competition's results are public (§4.7). `BR-REC-002` covers the competitor page, search and competitor list only.

## 10. Edge cases

- Born on 29 February: 13 and 18 are reached on 28 February in other years (Q42).
- A competitor whose only entry is withdrawn, and who has no results, no longer has a public page.
- A result linked to a withdrawn entry counts: the person did compete.
- The only competitor in a class gets 1st place without a match. The placement counts, and there are no wins.
- A placement without matches, or matches without a placement, is shown as it is; the missing part is left empty.
- Namesakes in search are told apart by club only. Year of birth isn't shown.
- Two people change the settings at once: `If-Match` on `updatePerson` refuses the second with 412.
- A long career (100+ matches) must stay usable on a phone (F9).

## 11. Open questions

| Question | Working assumption built | Affects |
|---|---|---|
| Q13 — Names in results after deletion | Results keep the name; the page is gone | BR-REC-003, BR-REC-021 |
| Q31 — Byes, walkovers, disqualifications | Byes aren't counted; a walkover is a win and a loss; a disqualification is a loss; a walkover that doesn't tell who won is listed without a win or loss | BR-REC-013, BR-REC-014 |
| Q34, Q65 — Other ways of winning | Ippon, Waza-ari and Yuko; everything else is "other" with the reason | BR-REC-015 |
