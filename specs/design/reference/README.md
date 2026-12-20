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

Not captured:
- **Registration closed** (deadline passed, competition still to come): the prototype has no competition in this state. Its scenario list covers open, full, not yet open, cancelled and completed only.
- **English page missing → Finnish shown with notice**: it appears only in the English UI, and these references are in Finnish. Switch to EN in the prototype to see it on "Matkat ja majoitus" and "Yhteystiedot".

## F3 · Sign in

`F3-sign-in-390.png` and `F3-sign-in-1440.png` show the sign-in screen after signing out in the account menu. Run `node tools/prototype-screenshots/capture.mjs F3-sign-in` to capture just this screen.

## Re-running

From the repository root, after `pnpm install`:

```sh
pnpm exec playwright install chromium   # once, downloads the browser
pnpm screenshots:prototype
```

The script is [`tools/prototype-screenshots/capture.mjs`](../../../tools/prototype-screenshots/capture.mjs). It reloads the prototype for every screen, clicks to it in both frames, and overwrites the files here. To capture another flow's screens before its slice starts, add them to `SCREENS` in the script and a section to this README.
