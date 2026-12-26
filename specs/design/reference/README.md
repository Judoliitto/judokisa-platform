# Prototype reference screenshots

Reference screenshots of the HTML prototype (`../Judokisa F1-F10 standalone.html`), taken at the two widths the prototype shows: the phone frame at **390 px** and the web frame at **1440 px**. They are what a slice's screens are compared with ([design-system.md §6](../../design-system.md#6-following-the-ux-brief-and-the-prototype)).

Each file is named `<flow>-<screen>[-<state>]-<width>.png` and shows the whole screen, scrolled content included. All are in Finnish, with the prototype's default persona (Sanna Lehtinen, signed in).

## F1 · Find a competition and get the essentials

[UX brief F1](../../ux-brief.md#f1-find-a-competition-and-get-the-essentials--spectator-sanna). Screens and states:

| Screen | File (`-390.png`, `-1440.png`) | Shows |
|---|---|---|
| Front page / competition list | `F1-calendar` | Upcoming competitions with registration states, search and filters, "Käynnissä nyt" card |
| | `F1-calendar-past` | Past competitions shown ("Näytä menneet kilpailut") |
| Competition overview | `F1-overview-open` | Registration open, deadline countdown (Tampereen Talvijudo 2026) |
| | `F1-overview-full` | Full, waiting list (Pohjoisen Judokisat 2027) |
| | `F1-overview-not-open` | Registration not yet open (Judon SM-kilpailut 2027) |
| | `F1-overview-cancelled` | Cancelled banner (Rovaniemen Joulujudo 2026) |
| | `F1-overview-completed` | Completed (Savon Judo 2026) |
| Info page | `F1-info-general` | Info tab, first page "Yleistä" |
| | `F1-info-menu` (390 only) | The phone's page menu opened; on the web it is always visible |
| | `F1-info-schedule` | "Aikataulu" |
| | `F1-info-weigh-in` | "Punnitus" |
| | `F1-info-entry-fee` | "Osallistumismaksu" |
| | `F1-info-travel` | "Matkat ja majoitus" |
| | `F1-info-contacts` | "Yhteystiedot" |
| Competitors tab | `F1-competitors` | "Kilpailijat" tab of Lahden Marraskuun Judo 2026 (live competition, public list) |

Not captured:
- **Registration closed** (deadline passed, competition still to come): the prototype has no competition in this state. Its scenario list covers open, full, not yet open, cancelled and completed only.
- **English page missing → Finnish shown with notice**: it appears only in the English UI, and these references are in Finnish. Switch to EN in the prototype to see it on "Matkat ja majoitus" and "Yhteystiedot".

## F3 · Sign in

`F3-sign-in-390.png` and `F3-sign-in-1440.png` show the sign-in screen after signing out in the account menu. Run `node tools/prototype-screenshots/capture.mjs F3-sign-in` to capture just this screen.

## F4 · Register a child or a person for a competition

[UX brief F4](../../ux-brief.md#f4-parent-adds-a-child-and-registers-them--sanna). Sanna's registration runs in three steps: Kuka (who), Sarjat (categories per person), Vahvistus (review and confirmation). Screens and states:

| Screen | File (`-390.png`, `-1440.png`) | Shows |
|---|---|---|
| Choose persons | `F4-register-choose-persons` | Step 1 on Tampereen Talvijudo 2026, nothing chosen yet |
| Per-person form | `F4-register-person-form` | Step 2 for Eetu and Iida: category and weight per person, contact details |
| Ineligible category | `F4-register-ineligible-category` | Eetu (9 years old) in U21 miehet: amber warning, registration still allowed |
| Full competition | `F4-register-full-competition` | Pohjoisen Judokisat 2027 is full: step 1 with the notice "Kilpailu on täynnä" and the button "Seuraava". Reached with "Ilmoittaudu jonotuslistalle" on the overview |
| Review | `F4-register-review` | Step 3 "Tarkista ja vahvista" for Tampere, two persons |
| Confirmation | `F4-register-confirmation` | Two registrations confirmed, change and cancel dates |
| Waitlisted confirmation | `F4-register-waitlisted-confirmation` | Eetu on the Pohjoisen waiting list, position 7 |

**Full category not captured:** the prototype has no state where one category is full for Sanna. The only full state is the whole competition (Pohjoisen Judokisat 2027, `F4-register-full-competition`). The per-category full state (the issue's "full category") is therefore not in the prototype; it needs a design decision before a reference exists.

**My registrations** (`Omat ilmoittautumiset`, reached from the confirmation screen):

| Screen | File (`-390.png`, `-1440.png`) | Shows |
|---|---|---|
| My registrations | `F4-my-registrations` | One page with three competitions: Tampereen Talvijudo 2026 (normal: "Ilmoitettu", "Muutokset 5.12.2026 asti", change and withdraw buttons), Pohjoisen Judokisat 2027 (waitlisted: "Jonotuslistalla 3."; the app says "Jonossa 3.", #418), Lahden Marraskuun Judo 2026 (after the changes deadline: "Muutosaika on päättynyt", no buttons) |
| Withdraw question | `F4-my-registrations-withdraw` | Eetu's "Peru" in Tampere opened: "Perutaanko Eetun ilmoittautuminen?" with "Kyllä, peru" and "Peruuta" |

The three My registrations states are rows on one page, so they share one file. The files are opened from the confirmation screen's "Omat ilmoittautumiset" button.

**Family (My people, add a child, own profile)** is drawn with Sanna (adult guardian, signed in by default) and Aino (15, own login, signed in with the prototype's "Aino" code shortcut). [Delegations §5](../../features/delegations.md#5-ui-states) names the states.

| Screen | File (`-390.png`, `-1440.png`) | Shows |
|---|---|---|
| My people | `F4-family-my-people` | Sanna (Minä), Eetu and Iida as guardian, each with their registrations and history links; "+ Lisää lapsi" |
| My people, pending link | `F4-family-my-people-pending` | After a link request for Oona Lehtinen: "Linkki odottaa vahvistusta", "Peru pyyntö", toast "Linkityspyyntö lähetetty." **Conflict with the spec (the spec wins):** the card shows the record's date of birth and club, and "Vantaan Jukara:n seuran edustaja" as who confirms the link. Delegations §5 and BR-ID-031 forbid both; build the pending card without them. See the note below the table of this section. |
| Add child | `F4-family-add-child-choice` | The choice: "Luo uusi lapsi" or "Linkitä olemassa oleva lapsi" |
| | `F4-family-add-child-form` | New child form, empty: name, date of birth, sex, club, belt, "Tallenna lapsi" |
| | `F4-family-add-child-created` | After saving the new child: Elsa Lehtinen (born 9.5.2019) listed as guardian, toast "Elsa Lehtinen lisätty." |
| | `F4-family-add-child-link-request` | Link form after a search found Oona Lehtinen: "Kuka vahvistaa linkin?" (conflicts with the spec, see the note below; club representative, other guardian, federation admin, the child with own login at 13+), "Lähetä linkityspyyntö" |
| Own profile ("Omat tiedot") | `F4-family-own-profile-adult` | Sanna, adult, signed in with Google: full form, "Tallenna" |
| | `F4-family-own-profile-teen` | Aino, 15, signed in with email code: form with club, belt and default weight class |
| Who can act for me | `F6-who-can-act-request-waiting` | Aino as a teen: Tiina Koskinen's guardian request, "Odottaa hyväksyntääsi", "Hyväksy" / "Hylkää"; the under-18 notice; trusted helpers locked until 18 |
| | `F6-who-can-act-approved` | After "Hyväksy": Tiina Koskinen "Voimassa 21.5.2029 asti", toast "Huoltajalinkki hyväksytty." |

The child in the link screens (`F4-family-my-people-pending`, `F4-family-add-child-link-request`) is Oona Lehtinen, the child record of [sample-data.md](../../sample-data.md) §1 (born 9.5.2019, Vantaan Jukara, not yet Sanna's child). The child in the create screen (`F4-family-add-child-created`) is Elsa Lehtinen (born 9.5.2019), the made-up child of the Elsa row in [sample-data.md](../../sample-data.md) §1, typed into the form only: no record, no seed row, so the create flow does not duplicate a known record.

**Conflict with the spec (the spec wins):** `F4-family-add-child-link-request` shows the matched record's name, date of birth and club, and the list "Kuka vahvistaa linkin?". [Delegations §5](../../features/delegations.md#5-ui-states) ("Possible existing record": no details of the record, and not who can confirm it) and BR-ID-031 forbid both. Build the screen without them; the reference is not the target for this part.

**Conflict with the spec, add child (the spec wins):** `F4-family-add-child-choice` asks whether to create a child or link an existing one, and `F4-family-add-child-form` has a belt field. There is one form: `addChild` matches the entered child and answers which it was (BR-ID-031), and it takes no grade. The grade is set on the child's profile (Q142).

**Conflict with the spec, pending card (the spec wins):** `F4-family-my-people-pending` shows the matched record's date of birth and club, and "Vantaan Jukara:n seuran edustaja" as who confirms the link. [Delegations §5](../../features/delegations.md#5-ui-states) (pending request: "not who can confirm it") and BR-ID-031 forbid both. The reference image is kept; build the pending card without these details and without the confirmer. It also leaves out the date the request expires, which the card must show (§5, BR-ID-031).

**Family states of [delegations §5](../../features/delegations.md#5-ui-states) the prototype lacks** (checked in the prototype's account menus for Sanna, Aino and Mikko, and by signing up as a new user):

- My people: **Empty** (the prototype's new-user path goes to onboarding, not to an empty list).
- My people: **pending request rejected and expired** (only pending is drawn). Rejected and expired guardian requests are in the #435 mockup.
- Add child: **Possible existing record** ("Eetu may already be in Judokisa…") and **Can't be added here** (several records, or an adult). The search only shows "Löytyi" or "Ei löytynyt".
- Requests to decide (F6, guardians and athletes 13+): no separate list. Aino's request is inline on Who can act for me.
- Club guardian requests (F5): not found. Mikko's menu has "Seuran jäsenet", but its content was not checked.
- Who can act for me: **blocked clubs ("unblock")** and **pending invitations**.
- Who can act for me: **under 13, read-only** ("your guardian manages these"). No under-13 persona; in the #435 mockup.
- Invite: **form and sent** (type and email, resend and revoke). Not in the prototype, and not in #435's stated scope either, so it still needs a reference.
- Invitation landing (valid, expired, used, revoked): in the #435 mockup (own-login invitation and its landing page).
- 18th-birthday notice: the prototype shows the athlete's part as a banner on Who can act after "Simuloi 18-vuotispäivä" ("Huoltajalinkit päättyivät automaattisesti"), not as its own screen. The former-guardian view is not in the prototype.

## F8 · Manager sets up and runs a competition (mockup)

The prototype has no F8 screens, so these are captured from a separate static mockup, [`../F8-competition-setup-mockup.html`](../F8-competition-setup-mockup.html) (issue #164), drawn in the prototype's visual language with only design-system tokens. Open it from a checkout after `pnpm install`: without a hash it lists the screens and the new components and tokens they need; `#<screen>` opens one screen, laid out for the window's width. States come from [competitions.md §5](../../features/competitions.md#5-ui-states) and [UX brief F8](../../ux-brief.md#f8-manager-sets-up-and-runs-a-competition--leena). Persona per screen as noted; "today" is 22.11.2026. **Awaiting Markus's approval before slice 3 UI work starts.**

| Screen | File (`-390.png`, `-1440.png`) | Shows |
|---|---|---|
| My competitions | `F8-my-competitions` | Leena's draft with "3 kohtaa puuttuu julkaisusta", and her completed 2026 edition |
| Create competition | `F8-create` | From scratch, as Administrator Kaisa: every level, KV included |
| | `F8-create-copy` | Copying Espoon Kevätjudo 2026: what is and isn't copied, dates moved 364 days |
| | `F8-create-commission` | As Commission member Antti: KV is the only level he may create |
| Setup | `F8-setup-draft` | Sections, setup checklist with links to 3 missing items, Publish disabled with its reason |
| | `F8-setup-copied` | "Tarkista päivät" after copying; invitation not copied |
| | `F8-setup-read-only` | As Competition Responsible Heidi: settings read-only with "Vain kilpailunjohtaja voi muuttaa tätä", logistics and referee need editable |
| | `F8-setup-conflict` | Logistics save answered 412: someone else saved first, reload |
| | `F8-setup-published` | Status panel, "Voit merkitä kilpailun päättyneeksi 13.3.2027 alkaen", cancel |
| Publish | `F8-publish-dialog` | Confirmation over the complete setup page |
| Cancel | `F8-cancel-dialog` | Published competition (Rovaniemen Joulujudo 2026): reason fi/en, 58 competitors and 9 referees notified, typed name |
| | `F8-cancel-dialog-draft` | Never-published draft: nobody is notified |
| Complete | `F8-complete-dialog` | On the end date (Lahden Marraskuun Judo 2026) |
| Category editor | `F8-categories` | Ordered list, drag handle and move buttons, P15 just moved |
| | `F8-category-edit-has-entries` | T15 of Tampereen Talvijudo 2026 with 18 entries: delete and used weight classes locked |
| Extra fields | `F8-extra-fields` | Field list and a new select field being added |
| Staff | `F8-staff` | As Leena: rows by role, primary contact star, add and remove for the roles she may assign |
| | `F8-staff-add` | Add dialog: role, search by name or email, result with name, club and birth year only |
| | `F8-staff-no-manager` | As Administrator Kaisa after the manager was removed: warning |
| Video settings | `F8-video` | Layout choice, one URL per tatami (3 tatami), blocks, preview |
| | `F8-video-invalid-url` | Tatami 2 "http://example.com/live": "Käytä YouTube- tai Vimeo-osoitetta." |

Design choices to approve:
- The management area of a competition has five tabs: Asetukset, Sarjat, Lisäkentät, Henkilöstö, Video. The setup page (Asetukset) holds the form sections and shows categories, extra fields and video as summary rows linking to their own tabs, since those are list editors. Each form section saves on its own, matching the permission action that owns its fields (competitions.md §3), so a Competition Responsible gets an editable logistics section in an otherwise read-only page.
- The checklist lists every publish requirement, missing ones first as links to the field. Completing is not offered before the end date; the status panel says from when it is.
- "Omat kilpailut" is a header item for accounts that manage a competition.

Not drawn: loading, error and permission-denied states (the existing skeleton and Notice patterns), and validation errors other than the video URL.

Re-run: `pnpm screenshots:f8-mockup` (all) or `node tools/prototype-screenshots/capture-f8-mockup.mjs F8-staff` (some). The new components and tokens the screens need are listed on the mockup's index page.

## Own-login invitation and family states (slice 5, #435)

Source: the mockup [family-invitation-mockup.html](../family-invitation-mockup.html), approved by Markus on 24.12.2026. Finnish, phone 390 px and web 1440 px. Each name below has `-390.png` and `-1440.png`.

| State | Screenshots |
|---|---|
| My people: invite a child, the email form, `email_in_use` | `F4-people`, `F4-invite-form`, `F4-invite-email-in-use` |
| My people: pending invitation, new invitation made, revoke | `F4-invite-pending`, `F4-invite-renewed`, `F4-invite-revoke` |
| Invitation landing page | `F4-landing-valid`, `F4-landing-expired`, `F4-landing-used`, `F4-landing-revoked` |
| Guardian request: pending, rejected, expired | `F4-request-pending`, `F4-request-rejected`, `F4-request-expired` |
| Who can act for me, under 13 with own login | `F6-who-under-13` |

The account email on the card of a child with their own account is shown only to viewers with `view_contact` for the child (authorization.md §4: guardians and trusted helpers), so a coach never sees it. A guardian stops seeing it when the guardian link ends.

Not drawn: loading and other errors (the existing skeleton and Notice patterns), and the navigation's bottom bar, language switch and Haku (design-system.md §5.3 applies).

Re-run: `node tools/prototype-screenshots/capture-family-invitation-mockup.mjs` (all), or add state names.

## Re-running

From the repository root, after `pnpm install`:

```sh
pnpm exec playwright install chromium   # once, downloads the browser
pnpm screenshots:prototype
```

The script is [`tools/prototype-screenshots/capture.mjs`](../../../tools/prototype-screenshots/capture.mjs). It reloads the prototype for every screen, clicks to it in both frames, and overwrites the files here. To capture another flow's screens before its slice starts, add them to `SCREENS` in the script and a section to this README.

## Offline mockups

After `pnpm install`, open `competitor-pages-mockup.html`, `results-mockup.html` or `results-upload-mockup.html` directly from `specs/design/`. They use the white federation logo and the installed Barlow and Barlow Condensed fonts (SIL Open Font License) from `packages/ui`. No server or network is needed.

For a single HTML file to share, run `node tools/prototype-screenshots/export-mockups.mjs` from the repository root. It regenerates all three files in `artifacts/mockups/` with the fonts and logo embedded. Edit the sources in `specs/design/`.

## Omat: menu, back link and page (slice 5b, Q144)

Source: the mockup [omat-navigation-mockup.html](../omat-navigation-mockup.html), reviewed by Markus on 25.12.2026. Finnish, phone 390 px and web 1440 px.

| Name (`-390.png`, `-1440.png`) | Shows |
|---|---|
| `OMAT-menu` | Leena's Valikko and account menu |
| `OMAT-menu-no-bar` (390 only) | Sanna's Valikko on a page without the bottom bar |
| `OMAT-back` | Henkilöt, with Back to Omat |
| `OMAT-back-deeper` | Eetu's profile, with Back to Henkilöt. The form is only a sketch: the profile screen doesn't change |
| `OMAT-organizer` | Omat for Leena, with an upcoming task |
| `OMAT-parent` | Omat for Sanna, with children and only past tasks |
| `OMAT-teen` | Omat for Aino, without Tehtävät and with a request to decide |

Re-run: `node tools/prototype-screenshots/capture-omat-navigation-mockup.mjs` (all), or add names.

## Results of a past competition (slice 7)

Source: the mockup [results-mockup.html](../results-mockup.html), Markus chose variant B, with matches, on 26.12.2026. Spec: [results-interface.md](../../features/results-interface.md). Finnish, phone 390 px and web 1440 px. All people and results are made up. The upload screens have [their own mockup](#publishing-results-slice-7).

| Name (`-390.png`, `-1440.png`) | Shows |
|---|---|
| `results-compare.png` (one file) | The choice of Q159: A placements only, B with matches |
| `results-overview`, `results-search`, `results-search-club` | Tulokset tab, and its search by name and by club |
| `results-bracket8`, `-bracket8-byes`, `-bracket16`, `-bracket32`, `-bracket32-full` | Knock-outs. 390 only: `results-bracket16-chart`, `results-bracket32-first-round` |
| `results-pool`, `-pool5`, `-two-pools`, `-best-of-three` | Other draw systems |
| `results-match`, `results-match-rows` | Match details, and every kind of match row |
| `results-clubs` | Medal table by club: last and optional (Q160) |
| `results-a-overview`, `-a-bracket16`, `-a-bracket32`, `-a-pool` | Variant A of Q159, not chosen. Also what an age group limited to placements would look like |
| `results-live-overview`, `-live-category`, `-live-pool` | **Later, not slice 7:** the same components during a competition |
| `results-state-not-uploaded`, `-state-no-results`, `-state-draw-unknown`, `-state-no-hits` | Special states |

Re-run: `node tools/prototype-screenshots/capture-results-mockup.mjs` (all), or add names.

## Publishing results (slice 7)

Source: the mockup [results-upload-mockup.html](../results-upload-mockup.html) (step 7.8), reviewed by an agent; Markus waived his own review and can ask for changes later. Spec: [results-interface.md](../../features/results-interface.md) §5. Finnish, phone 390 px and web 1440 px. All people and results are made up. The mockup's opening comment lists its working assumptions (U1 to U10). The trial run of #664 changed the texts of the checklist and added two items: [results-judoshiai-files.md §3.2](../../features/results-judoshiai-files.md) has what is built.

| Name (`-390.png`, `-1440.png`) | Shows |
|---|---|
| `results-upload-choose`, `-checking`, `-summary` | Choosing the files, the check, and what was found before publishing |
| `results-upload-summary-warnings` | Every warning of `BR-RES-018`, each accepted separately |
| `results-upload-confirm-publish`, `-confirm-replace`, `-published`, `-history` | Publishing, replacing, and the earlier publications |
| `results-upload-refused`, `-refused-reasons`, `-conflict` | Refused, failed or overtaken |
| `results-upload-may-not-upload`, `-not-open`, `-completed-operator`, `-completed-admin` | Who may publish, and when |
| `results-upload-checklist` | What the operator sets up in JudoShiai |
| `results-upload-public-unfinished`, `-public-unfinished-class`, `-public-withdrawn` | Public pages: an unfinished class and a pool from which someone withdrew |

Re-run: `node tools/prototype-screenshots/capture-results-upload-mockup.mjs` (all), or add names.
