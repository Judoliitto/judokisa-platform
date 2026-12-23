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
| Full competition | `F4-register-full-competition` | Pohjoisen Judokisat 2027 is full: notice "Kilpailu on täynnä", button "Ilmoittaudu jonotuslistalle" |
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

Source: the mockup [family-invitation-mockup.html](../family-invitation-mockup.html), not yet approved. Finnish, phone 390 px and web 1440 px. Each name below has `-390.png` and `-1440.png`.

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
