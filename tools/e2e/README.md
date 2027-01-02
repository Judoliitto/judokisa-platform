# Browser tests

Tests of the public pages in a real browser (Chromium, Playwright), against the running local
stack. CI's `Local stack` workflow runs them in parts at the same
time, each on its own stack; [shards.mjs](../ci/shards.mjs) says which files go together.

```bash
pnpm exec playwright install chromium
```

```bash
JUDOKISA_CLOCK=2026-11-22T10:00:00+02:00 pnpm dev
```

```bash
pnpm test:e2e
```

The first command is needed once; run the last one in a second terminal. The clock starts at
the sample data's "today" (sample-data.md §2), so the calendar shows the competitions the
checks look for.

The test files run one at a time: they share one database and one API.

| Check | What fails it |
|---|---|
| `AC-UI-004`, every public page | A request or WebSocket to any origin but the local web address, or a `preconnect` / `dns-prefetch` hint to one. Nothing is clicked; what loads only on a click (video) is checked by `AC-PRV-008` |
| `AC-PRV-008`, the video page of Lahden Marraskuun Judo 2026 | A request to another origin before tatami 1's stream is started; after the start, no request for its youtube-nocookie.com player, or one to any other origin. Foreign requests are aborted, so nothing reaches YouTube |
| `AC-UI-006`, every Finnish page, at 390 px and at 320 px with 200 % text | Text that is cut off, reaches outside the page or its button, link, tab or heading, or lies on other text; a page or tab row that scrolls sideways |
| `AC-CMP-002`, the calendar search form (`calendar.test.mjs`), with and without JavaScript | Filtering by month 2027-04 doesn't show only Judon SM-kilpailut 2027, or searching "pohjoisen" doesn't find Pohjoisen Judokisat 2027 |
| `AC-REG-001`, `AC-REG-008`, `AC-REG-010`, the registration form (`registration.test.mjs`), signed in as Sanna Lehtinen | The persons, the pre-selected category, the warnings, the missing date of birth or an email don't behave as the form should, or a step overflows |
| `AC-REG-003`, `AC-REG-007`, `AC-REG-012`, sending the form (`registration.test.mjs`) | A double press sends twice, a warning is sent unaccepted, the place on the waiting list is missing, or a retry sends more than the failed row. The entries made are withdrawn again |
| The family's registration (`registration.test.mjs`) | What Sanna registers, changes and withdraws doesn't show the same way in My registrations, in Iida's own account and in the public list |
| My registrations (`registration.test.mjs`) | Changing or withdrawing an entry fails, more than the change is sent, a changed entry or a full category has no message, a closed one can still be withdrawn, or the list, the form or Omat overflows |
| `AC-REG-101` to `AC-REG-103`, the organizers' Competitors tab (`entries.test.mjs`), signed in as a persona | An entry, its contact details or flags are missing, a Competition Responsible can't change or withdraw an entry, a change or promotion fails, the focus is lost, or the list or dialog overflows. What the sample data lacks is added to the database and removed again |
| `AC-REG-117`, the file for JudoShiai (`entries.test.mjs`), signed in as Leena | The file doesn't download, a move doesn't show the warning, a new download doesn't clear it, a changed email shows it, or a failed read or download says nothing. The download records and the entry added are removed again |
| `AC-REG-118`, `AC-REG-119`, selecting on the Competitors tab (`entries.test.mjs`), signed in as a persona | A completed competition has checkboxes, the bar loses or miscounts the selection while filtering, it stays after the status changes or a read drops the entry, it doesn't take the bottom bar's place, the address doesn't filter the tab, or the page overflows |
| `AC-REG-112` to `AC-REG-116` and `AC-REG-119`, moving entries (`entries.test.mjs`), signed in as Leena and Heidi | A Competition Responsible can't move what fits or can move over capacity, a warning, a full category or an entry someone else changed doesn't stop the move, a double press sends twice, the unfinished move is lost or stored, more than 100 can be sent, the focus is lost or the dialog overflows. The entries and the category added are removed again |
| The competition's tab bar (`tab-bar.test.mjs`), at 320 × 640 with 200 % text and at 390 × 844 | The bar sticks over a low window or not over a tall one, a focused control is under it or under a table's sticky headings, or the headings don't follow a bar of two rows |
| The texts that a page loads (`texts.test.mjs`), also signed in as Leena and Kaisa | A Finnish public page asks for other texts than its own base file, or changing the language or moving to a management or administration page in the browser loads a new document, misses a text or renders unlike the server |
| `AC-UI-006` and the manager shell (`manage.test.mjs`), signed in as a persona | My competitions or the competition tabs don't open, a user who manages nothing sees the link, or a management page overflows |
| `AC-ID-019`, `AC-ID-030`, Who can act for me (`who-can-act.test.mjs`), signed in as Iida and Aino | A guardian, coach or club is missing, a contact detail shows, a coach has an action, approving doesn't ask first or save, or the page or dialog is too wide. The coach link is added to the database and removed, and Tiina's request is put back |
| `AC-REC-004`, `AC-REC-005`, `AC-REC-017`, the private record (`private-record.test.mjs`), signed in as a persona | A figure, a competition or a match is missing, a name links that shouldn't, someone without a right sees more than "Sivua ei löytynyt", a state has no text, changing the tab scrolls the page, or the page overflows |
| `AC-ADM-001` to `AC-ADM-003`, `AC-ADM-017` and `AC-ADM-031`, the Users page (`admin-users.test.mjs`), signed in as a persona | A person or their account status is missing, the search text reaches an address or storage, the register is listed without a search, the federation roles aren't explained as on the person's page, someone who isn't an Administrator sees the page or sends a search, the Ylläpito tab moves another, or the page isn't accessible or overflows |
| `AC-ADM-003`, `AC-ADM-004`, `AC-ADM-006`, `AC-ADM-007`, `AC-ADM-014` and `AC-ADM-017`, a person's page (`admin-person.test.mjs`), signed in as Kaisa, Sanna, Jari and Ville | A visit reads the person twice or records more than one opening, someone who isn't an Administrator sends a request for the person, a phone number reaches the history, a conflict loses the typed text, a date of birth across 18 is saved without asking, a guardian keeps access after it, an entry changes or isn't flagged, the history has the wrong order or values, or the page isn't accessible or overflows. Jari Mäkelä's and Iida Lehtinen's details are put back; the audit entries stay, except openings of the people whose openings are counted |
| `AC-ADM-008` to `AC-ADM-010`, `AC-ADM-012`, `AC-ADM-013` and `AC-ADM-016`, and flow F10 from the search to the history (`admin-roles.test.mjs`), signed in as Kaisa, Jari, Iida, Leena and Antti | A role doesn't work from the next request or stays after it is removed, a minor Administrator gets past the age rules, one can shut oneself out or isn't told why not, a shut-out account's session goes on or its roles are lost, an account is blacklisted without a reason, the reason reaches an address, storage or the person, Administrator is given without typing the name, a child left without a guardian isn't named, a refusal isn't explained, the focus is lost after a dialog, or axe finds a problem. Roles, statuses and Jari Mäkelä's phone number are put back; the audit entries stay, except earlier openings of Jari |
| `AC-ADM-021`, `AC-ADM-023`, `AC-ADM-024` and `AC-ADM-025`, Pyynnöt (`admin-requests.test.mjs`) | Eligibility or order is wrong, a private field appears, the list records an opening, verification is missing, a late decision is accepted, a failed read cannot be retried, or accessibility fails. The changed request rows, account status and temporary role are put back |
| `AC-UI-013`, Omat's groups (`omat.test.mjs`), signed in as a persona | A child, the waiting request or the competition is missing, a group that can't apply shows, a pending request lists a person, a failed read looks empty, a link pressed right after sign-in is lost, or Omat overflows |
| `AC-REC-007`, `AC-REC-008`, the picture and visibility on the profile (`profile.test.mjs`), signed in as Iida, Sanna and Eetu | A picture can't be chosen with the keyboard or isn't saved, the belt doesn't follow the grade, the page can't be hidden and shown, Eetu gets a control or no reason, or the profile overflows. Eetu's login is added to the database and removed, and both persons are put back |
| `AC-REC-007`, `AC-REC-009`, `AC-REC-012`, the competitor pages from end to end (`competitor-slice.test.mjs`), signed in as Iida and Sanna | A name in the competitor list doesn't link to the page, hiding leaves the page, the search result or the link, the private record is lost or doesn't say so, or the avatar or its belt differs between the profile, both records and search. Iida's person is put back |
| `AC-RES-013` to `AC-RES-015` and `AC-RES-018`, publishing results (`results-upload.test.mjs`), signed in as Kaisa, Leena and Heidi | A Competition Responsible can publish, a check publishes or miscounts, a refused file or a warning has no text, publishing or replacing fails, a dropped connection claims to know what happened, or the tab overflows. Savon Judo 2026's results are put back afterwards, and a copy of it is made and removed |
| `AC-RES-004`, `AC-RES-010`, `AC-RES-011`, the class page (`class-results.test.mjs`) | A pool isn't a table, a match can't be reached or read by keyboard or screen reader, axe finds a problem, the page scrolls sideways or is indexed, or a match is missing without JavaScript. Only reads |
| A competition's results from end to end (`results-flow.test.mjs`), signed in as Leena and Kaisa | The IDs in the file for JudoShiai aren't those the results come back with, files saved too early don't warn, a parent can't get from the competition to a class and a competitor and back, a hidden competitor is linked, a correction doesn't change both competitors' pages, the manager can publish after the competition or the administrator can't, or axe finds a problem. The results, download records, status and visibility of Lahden Marraskuun Judo 2026 are put back |
| `AC-ID-017`, a new child (`registration.test.mjs`) | Sanna can't add Elsa from the registration form, or she isn't chosen there or her entry isn't saved. The entry is withdrawn and Elsa removed again |
| `AC-ID-018`, asking to be a guardian (`who-can-act.test.mjs`), signed in as Tiina | Tiina sees anything of Aino before the approval, or not Aino in My people after it. Tiina's date of birth is entered and the seed's request made again, and both are put back |
| `AC-ID-007`, the new child's own login (`invitation.test.mjs`) | The message to this run's address doesn't arrive, its link doesn't make the account, or it works a second time. Elsa and the account are removed |

## Adding a page

Add it to `publicRoutes` in [routes.mjs](routes.mjs), in the same pull request as the page:

```js
{ path: "/kilpailut/pohjoisen-judokisat-2027", locale: "fi", shows: ["Täynnä"] },
```

- `path`: a page with sample data (`specs/sample-data.md`), in Finnish, and again in English
  under `/en`.
- `shows`: texts that must be visible. Name the state the page is there to show, such as
  "Täynnä": a status is never shown by colour alone (BR-UI-009).
- `open`: for a view without an address of its own, the steps to reach it:
  `open: (page) => page.getByRole("button", { name: "Näytä menneet kilpailut" }).click()`.

## When a page fails

Fix it in the pull request that adds or changes the page. A problem in code you are not
changing gets a bug issue, and an entry in `knownProblems` in [routes.mjs](routes.mjs) that
names the issue.

[checks.test.mjs](checks.test.mjs) tries the checks against small broken pages, so that a
check which has stopped finding anything fails too.
