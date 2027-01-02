# Design system

| | |
|---|---|
| **Status** | Draft; §5.3 Navigation Approved (Markus, 22.12.2026, after slice 3b; changed by Q144, 25.12.2026) |
| **Area code** | `UI` |
| **Requirements** | [§7](requirements/7-non-functional.md) Accessibility, Performance, Maintainability; [§4.15](requirements/4.15-language-support.md) |
| **UX flows** | F1–F10 |
| **Depends on** | ux-brief.md §3, §3a, §6; the prototype in design/; ADR-0007 (React Router v8); developer-experience.md |
| **Last updated** | 1.1.2027 |

## 1. Goal

Every screen looks and behaves the same, follows the UX brief and the prototype, and meets WCAG 2.2 AA, whoever or whichever agent builds it. Colours, fonts, sizes, spacing and interactive behaviour are defined **once**, in `packages/ui`, and CI stops them from being redefined anywhere else.

## 2. Scope

**In scope**
- Design tokens, typefaces, type scale, shape, motion, spacing and layout.
- The component inventory, and where each component comes from.
- The rules that keep styling in one place, and how CI checks them.
- How screens are matched against the UX brief and the prototype.

**Out of scope**
- Screen content and states: each feature spec's "UI states" section.
- Info page block content rules: features/info-pages.md (Planned).

## 3. Where things live

| What | Where | Role |
|---|---|---|
| Rules and inventory | This file | What exists, and the rules for using it |
| Tokens | `packages/ui/src/tokens.css`, the only file that defines a colour, font, size, radius, shadow or spacing value | Implementation, single source of truth |
| Components | `packages/ui`: base components built on React Aria Components (Apache-2.0), styled with Tailwind v4 (MIT) using only our tokens | Implementation |
| Fonts | Barlow and Barlow Condensed (SIL Open Font License), self-hosted from our own origin through `packages/ui` | Implementation |
| Visual reference | The prototype in `design/`, and reference screenshots captured from it in `design/reference/` | What screens should look like |
| Text | The Finnish and English message catalogues | No text is written inside components or screens |

**Tailwind's default theme is cleared.** `tokens.css` sets Tailwind v4's `@theme` with the defaults reset, so only our tokens exist as classes; `bg-red-500` or `p-[13px]` doesn't compile or fails lint.

## 4. Tokens

Starting values come from the prototype's "Design tokens" sheet. Ratios are against white unless stated, and are checked by AC-UI-003.

### 4.1 Colour

| Token | Value | Use |
|---|---|---|
| `navy-600` | `#16447E` | Primary brand: header, title band, primary buttons, headings, links (9.6:1) |
| `navy-800` | `#0E2D55` | Live panel, footer, tatami labels, link hover, text on tints |
| `sky-500` | `#17ACE4` | Accent: followed star, accent bars, "Now" tag, call to action on navy (with `navy-800` text). **Never text on white** |
| `sky-300` | `#7FD3F2` | Labels and outlines on navy |
| `sky-200` | `#BFE9F9` | Date-block months on navy |
| `sky-50` | `#E3F5FC` | Followed row background |
| `on-navy` | `#FFFFFF` | Text and icons on navy |
| `on-navy-muted` | `#C9D6E6` | Secondary text on navy |
| `ink` | `#14202E` | Body text |
| `muted` | `#4A5868` | Secondary text: club, date, meta |
| `disabled` | `#8794A3` | Disabled controls, unfollowed star. **Never informative text** |
| `border` | `#C5CFDA` | Decorative edges (1.6:1 on white). Not for a border that identifies a control |
| `border-strong` | `#7A8796` | Borders of inputs and other controls whose border identifies them (3.6:1, Q91). In `tokens.css` since slice 1 (the calendar search form) |
| `line` | `#DDE3EA` | Dividers, table lines |
| `surface` | `#F3F6F9` | Panels, page sections |
| `bg` | `#FFFFFF` | Page background |
| `overlay` | `rgba(14,45,85,.6)` | Behind a dialog: `navy-800` at 60 % |
| `judogi-blue` | `#2453B8` | Blue judogi bar in match rows |
| `video-offline` | `#1B2836` | Offline video placeholder |

**Status sets.** Each has a foreground, background and accent. Warning and error are kept clearly apart from the blues, and red is never a brand colour.

| Set | Meaning | Foreground | Background | Accent |
|---|---|---|---|---|
| `success` | Open, live, success | `#17643F` | `#E6F4EC` | dot `#22B15E`, tag `#1F7A4D` |
| `warning` | Full, waiting list, warning | `#8A4B00` | `#FFF1D6` | bar `#E09200`, notice text `#6B3A00` |
| `error` | Cancelled, error | `#B3261E` | `#FDE8E8` | banner `#B3261E` with white text |
| `neutral` | Closed, completed, not open | `#44515F` | `#EEF1F5` | — |

**Medals:** gold `#F2C230`, silver `#D5DBE2`, bronze `#E2B48A`. These are always shown with the place number, never colour alone.

**Belts and avatars:** `belt-white` `#FFFFFF`, `belt-yellow` `#F2C230`, `belt-orange` `#E8741A`, `belt-green` `#1F8A4F`, `belt-blue` `#2453B8`, `belt-brown` `#7A4A22`, `belt-black` `#14202E`. The `avatar-*` tokens in `tokens.css` colour the gi, skin, hair, hair tie, eyes and fur of the ready-made avatars. The drawings use only these tokens, never status or belt tokens. Both are for pictures only, never for text, backgrounds or status. A belt always has an `ink` outline, and its colour is also given in words where it matters.

**Token names in `tokens.css`:** each colour is `--color-<token>`, used as `text-navy-600`, `bg-surface` and so on. Status sets are `<set>-fg`, `<set>-bg` and their accents (`success-dot`, `success-tag`, `warning-bar`, `warning-notice`, `error-banner`); medals are `medal-gold`, `medal-silver`, `medal-bronze`.

**Focus indicator:** a 2 px `navy-600` outline 2 px outside the element; `sky-300` on navy surfaces (marked `data-surface="navy"`); the system highlight colour in forced-colours mode.

### 4.2 Typefaces and scale

| Typeface | Use | Weights | Class |
|---|---|---|---|
| Barlow Condensed | Headings, tabs, names in match lists, numbers; italic for titles | 600, 700, 800; italic 700, 800 | `font-display` |
| Barlow | Body, labels, tables, buttons; tabular numbers for times | 400, 500, 600, 700 | `font-body` |

Weights are `font-regular` 400, `font-medium` 500, `font-semibold` 600, `font-bold` 700, `font-extrabold` 800; `tracking-wide` (0.04em) is for capitals.

**When the fonts load:** on a first visit, after the page works, so that they don't share a slow connection with the JavaScript. Until they arrive, text is in `Barlow Fallback` and `Barlow Condensed Fallback`: Arial, scaled to Barlow's width and line height (`fonts.css`), so most lines break at the same words. A line that only just fits may still break differently and move what is below it. The page asks for the fonts by setting `data-fonts` on `<html>`, and only then do `--font-body` and `--font-display` name Barlow. A browser that has loaded the fonts before sets it before the page is drawn, so Barlow shows at once from its cache. A page without JavaScript asks for the fonts straight away.

| Token | Example | Phone (px) | Web (px) | Fixed (phone / web) |
|---|---|---|---|---|
| `display` | Judokilpailut | 42 | 72 | |
| `title` | Competition name | 30 | 54, capitals | |
| `section` | Tulevat kilpailut | 26 | 26–34 | web 32 |
| `card-title` | List item name | 21 | 27 | |
| `tab` | Otteluvuorot | 17 | 19 | |
| `athlete` | Eetu Lehtinen | 19 | 20 | |
| `body` | Body text, line height 1.45–1.55 | 15–16 | 16–17 | 16 / 17, line height 1.5 |
| `meta` | Club, date (muted) | 13–14 | 14–15 | 14 / 15 |
| `label` | SC · Länsi-Suomi | 12 | 12–13 | 12 / 13 |

Sizes are defined in `rem`, so text scales with the user's setting and stays usable at 200 %. One class per token (`text-body`, `text-display`) gives the phone size below the `lg` breakpoint and the web size from it.

### 4.3 Shape, motion, spacing and layout

| Token group | Values |
|---|---|
| Skew | Buttons and segmented controls −8°; date blocks and tatami tabs −10°; hero bands and accent bars −12°. Content inside is counter-skewed so text stays upright |
| Radius | 2–4 px buttons, panels, search; 10–14 px inputs and cards on phone; 999 px chips and switches; 50 % avatars and medals |
| Borders | 1 px line; 1.5 px outline buttons; 2 px search, registration card, section rules; 3–4 px active tab underline |
| Elevation | Search `0 8–10px 20–28px rgba(14,45,85,.18)`; menus `0 12px 32px rgba(14,45,85,.18)`; toasts `0 12px 32px rgba(0,0,0,.3)` |
| Live indicator | 8 px `success` dot, pulse 1.6 s ease-in-out (opacity 1 → .35, scale 1 → .8); still when the user prefers reduced motion |
| Spacing scale | 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 |
| Touch targets | At least 44 × 44 px; rows and tabs 48–56 px |
| Phone layout | 16 px side padding; 56 px header; 48 px sticky tab bar; 64 px bottom bar (`spacing-16`) plus the device's safe area (§5.3) |
| Web layout | Max width 1240 px; 40 px gutters; 72 px header; 56 px sticky tab bar; main column plus a 300–420 px side column with a 48 px gap |

Where the prototype gives a range, slice 0a fixes one value per token and records it here.

**Fixed in slice 0a** (`tokens.css`):

| Token group | Value | Class |
|---|---|---|
| Breakpoints | `md` 768 px; `lg` 1024 px, where the web layout starts; `xl` 1152 px, below which the web header is tighter (slice 9a) | `md:`, `lg:`, `max-xl:` |
| Skew | −8°, −10°, −12° | `skew-control` and `unskew-control` (counter-skew) in packages/ui; `skew-block` and `unskew-block` for date blocks (slice 1) |
| Radius | 3 px buttons, panels, search; 12 px inputs and cards on phone; 999 px chips | `rounded-sm`, `rounded-lg`, `rounded-full` |
| Borders | 1.5 px outline buttons | `border-outline` in packages/ui |
| Elevation | Search `0 10px 24px rgba(14,45,85,.18)` | `shadow-search`, `shadow-menu`, `shadow-toast` |
| Spacing | 4 … 48 px as the scale, plus 44 px (touch target), 56 px and 72 px (headers); 64 px and 80 px for the date block (slice 1) | `p-1` … `p-12` (key = px ÷ 4), `size-11`, `h-14`, `h-18`, `size-16`, `w-20` |
| Layout | Max width 1240 px; phone frame 390 px | `max-w-page`, `max-w-phone` |
| Video | 16:9, a minimum height for video players | `aspect-video` |
| Live indicator | The pulse above | `animate-live-pulse` |
| Loading bar | 4 px `sky-300` over `navy-800`, 2/5 of the width, crossing in 1.2 s; still when the user prefers reduced motion | `animate-navigation-progress` |
| Focus ring | 2 px, offset 2 px | Global in packages/ui `styles.css` |

**Fixed in slice 1** (#44):

| Token group | Value | Class |
|---|---|---|
| Tab underline | 4 px; tabs 48 px high on the phone, 56 px on the web | `TabNav` (Link variant `tab`) |
| Side column | 420 px on the web | `w-side` |

**Fixed for the front page's band:**

| Token group | Value | Class |
|---|---|---|
| Band | At least 280 px high on the phone, 420 px on the web; the photo is cropped 32 % from the top | `min-h-hero`, `object-hero` |
| Skew | −12° | `skew-band` and `unskew-band` |

**Fixed in slice 2** (#142):

| Token group | Value | Class |
|---|---|---|
| Date field calendar | 352 px wide, or the window less 24 px when that is narrower | `w-calendar` in packages/ui |

**Fixed in slice 3b** (navigation, §5.3):

| Token group | Value | Class |
|---|---|---|
| Low window | Under 30rem high, or at least that | `short:`, `tall:` in packages/ui |
| Bottom bar | 64 px plus the device's safe area; the same room left under the page | `min-h-16`, `pb-safe`, `pb-bottom-nav` in packages/ui |
| Account button | 216 px (13.5 rem), signed in or out; a longer name wraps. Slice 9a: narrower where the tabs need the room (§5.3) | `w-account` |
| Current row | 4 px `sky-500` edge inside, on `sky-50` | `shadow-current` |
| Raised cards and panels: `Card`, `PersonCard`, `ClassCard`, `StatTiles`, `RegistrationPanel`, `SetupChecklist`, a finished or live `MatchCard`. Not fields, choices, rows of a list, dashed boxes or a `Notice` | `0 1px 4px rgba(14,45,85,.14)`, weaker than the medals on them | `shadow-card` |
| Buttons, chips, segmented controls, date blocks, the bars of `BarList` and the badges of `ClassTiles` that open | `0 1px 3px rgba(14,45,85,.25)`; none on a disabled button, a `text` button or `secondary-on-navy` | `shadow-control` |
| Medal | `0 1px 3px rgba(14,45,85,.35)` under places 1 to 3 | `shadow-medal` |

**Fixed in slice 4b** (competitor list mockup):

| Token group | Value | Class |
|---|---|---|
| Line part | 160 px (10 rem): what a part keeps before the next wraps under it | `basis-line-part` |
| Task column | 768 px (48 rem): the single column of a task on a wide page, e.g. publishing results | `max-w-column` |
| Sticky table heading | 2 px `line` under it | `shadow-heading` |

**Fixed in slice 3** (F8 mockup):

| Token group | Value | Class |
|---|---|---|
| Time box of a date and time | 104 px (6.5 rem) | `w-time` |
| Dialog | 560 px wide on the web; at most 92 % of the window's height | `w-dialog`, `max-h-dialog` |
| Scrolling row | No scrollbar | `scrollbar-none` |
| Chosen option | 1 px inner ring in `navy-600`, with a `sky-50` background | `shadow-selected` |
| Focus ring inside a control | As the global ring, for a control whose input is hidden or borderless | `focus-ring`, `field-focus` in packages/ui |

**Fixed in slice 7** (results mockup):

| Token group | Value | Class |
|---|---|---|
| Table | 256 px (16 rem) of its own space: narrower, as with very large text on a phone, a pool table is shown as a list | `@table:` |
| Bracket column | 13 to 17 rem, what lets all rounds fit between those | `bracket`, `w-bracket-column`, `grid-cols-bracket` in packages/ui |
| Pool table | At least 2 rem for each competitor's column and 11.5 rem for the rest; alone on the web 3 rem and 27.5 rem | `min-w-pool`, `w-pool` in packages/ui |

**Fixed in slice 9a** (F10 mockup):

| Token group | Value | Class |
|---|---|---|
| Header, 1024–1151 px | 16 px between the logo, the tabs and the rest; 8 px at each side of a tab | `lg:max-xl:` in `PageShell` and `Link` (`nav`) |
| Account button's name | Shown while the button has 176 px (11 rem) | `@max-account-name:` in `AccountMenu` |

### 4.4 Logo

The Suomen Judoliitto logo is used with the federation's permission. It is **excluded from EUPL-1.2 and CC BY 4.0**: see [TRADEMARKS.md](../TRADEMARKS.md). The files are in [packages/ui/assets/brand/](../packages/ui/assets/brand/README.md):

| File | What it is | Used |
|---|---|---|
| `judoliitto-logo-rgb.svg` | The official colour logo from judo.fi, unchanged | Header and footer in a light forced-colours theme, where the navy turns light |
| `judoliitto-logo-white.svg` | A recolour of that file: its dark blue (`#16447E`) changed to white | Header and footer, on navy |

`PageShell` draws the logo; screens don't place it themselves.

| Where | Logo height |
|---|---|
| Header, phone (bar 56 px) | 24 px |
| Header, web (bar 72 px) | 32 px |
| Footer | 24 px |

The image is always decorative (`alt=""`). In the header it sits in the link to the home page, and the link's `aria-label` is the accessible name, which includes "Suomen Judoliitto", the text shown in the logo (WCAG 2.5.3). In the footer the text beside it names the organisation.

## 5. Components

Base components wrap React Aria Components, which provide keyboard, focus and screen-reader behaviour. Domain components are built from base components only. Each component is built in the first slice that needs it.

| Component | Kind | UX brief §6 | First slice |
|---|---|---|---|
| Page shell: header, account menu, language switch, footer, skip link | Base | — | 0a; the account menu with navigation (§5.3) |
| Navigation: `BottomNav`, Valikko sheet, account menu (§5.3) | Base | Navigation | Navigation, before slice 4 |
| Loading bar between pages: `NavigationProgress` | Base | — | Site performance (#1066) |
| Today band (front page), Omat blocks | Domain | Navigation | Navigation, then each slice adds its Omat block |
| Button, Link, IconButton | Base | — | 0a |
| Tabs (sticky): `TabNav`, a navigation of links, one per subpage | Base | — | 1 |
| Status badge: `dot` in lists, `chip` on the competition header | Base | Status badges | 1 |
| Notice (info, warning, error; `banner` or `block`) | Base | Warning and flag patterns | 1 |
| Empty state, loading skeleton | Base | Empty states | 1 |
| Competition card, date block | Domain | — | 1 |
| Front page band: `PageHero`, a decorative photo with the heading and one sentence on skewed blocks, and the search over its lower edge. The blocks are opaque, so contrast doesn't depend on the photo | Base | — | Front page look |
| Deadline and countdown indicator: `RegistrationPanel`, `CapacityBar` | Domain | Deadline indicators | 1 |
| Text field, select | Base | — | 1 (pulled forward from slice 2 for the calendar search, AC-CMP-002; orchestrator decision 20.12.2026, #54) |
| Video player (click-to-load): a first-party placeholder with the tatami label, a play button and a notice naming the video service; the service's player loads only when the viewer starts it, then takes focus (privacy-and-data.md BR-PRV-013) | Domain | — | 1 |
| Code field, date field, checkbox, radio group, switch | Base | — | 2 |
| Dialog, menu, toast | Base | — | 2 |
| Avatar (picture or initials, several sizes) | Base | Profile picture / initials avatar | 2 |
| Persona shortcuts (development only) | Domain | — | 2 |
| Table (sortable, responsive) | Base | — | 3 |
| Filterable, sortable table (competitor lists): `FilterTable` | Base | — | 4b |
| Read-only field indicator | Base | Read-only field indicator | 3 |
| "Acting for" indicator | Domain | Acting for indicator | 4 |
| Person picker | Domain | Person picker | 4 |
| Weight class badges: `ClassTiles`, `ClassLegend` | Domain | — | 4d |
| Category chooser (proposed, eligible, ineligible) | Domain | Category chooser | 4 |
| Action bar of a task, in place of the bottom bar (BR-UI-011) | Base | Navigation | 4 |
| Steps of a task | Base | — | 4 |
| Card with rows | Base | — | 4 |
| Person card: `PersonCard`, `PersonCardSection`, `PersonCardGrid` | Domain | — | 5 |
| List of people with actions: `PeopleSection`, `PeopleRow` | Domain | — | 5 |
| Person as a link in a list: `PersonLinkRow` | Domain | Search result | 6 |
| Follow button and followed highlight | Domain | Follow button | Later |
| Medal, key figures and counts as bars: `Medal`, `StatTiles`, `BarList` | Domain | Record statistics | 6 |
| Results of a class: `ClassResults` (placements, match, bracket, pool table), `PlacementList` | Domain | Match row, score badge | 7 |
| File chooser with a drop area, and numbered instructions: `FileChooser`, `InstructionList` | Base | — | 7 |
| Live indicator, match row, score badge | Domain | Match row | Later |
| Info page blocks | Domain | Info page blocks | Later |
| Administration: `RoleList`, `RoleRow` and `RoleInfo`, `ChangeHistory`, `ValueChange`, `DialogSubject` | Domain | — | 9a |

**Built so far** (`packages/ui`; every one up to slice 2 is in the catalogue, §5.1, the slice 3 components join it with the screens that use them, and the slice 4 and 5 ones are in it from the start):

| Component | Slice | Notes |
|---|---|---|
| `RoleList`, `RoleRow`, `RoleInfo` | 9a | The federation roles of a person: a row has the role's name, what it allows and one button, "Grant" or "Remove", named for the role (`actionName` starts with the button's text). A held role has a tint, a `sky-500` edge and the words of `granted` as a `success` `StatusBadge` (BR-UI-009). `lockedReason` disables the button and says why under the row; `disabledBy` disables it for a reason shown elsewhere, e.g. a `Notice` over the list. The button stays the same element when the role changes, so focus returns to it from the dialog. `RoleInfo` is a row with only the name and what the role allows, for the list on the Users page (BR-ADM-031) |
| `ChangeHistory` | 9a | A change history, newest first as given: from `lg` a `Table` of time, actor, what, before and after; below it a list with what first, then the time and actor, then before and after. An entry without `values`, such as opening a page, is quieter and has no before and after. `isNotStored` mutes values that aren't kept. `emptyText` without entries |
| `ValueChange` | 9a | A value as it is and as it would be, side by side with an arrow, each with a label and a `detail`, e.g. a date of birth and the age |
| `DialogSubject` | 9a | Whom a dialog is about to act on: initials, the name and a `details` line that tells two people of one name apart |
| `PageShell` | 0a, 3b | The page frame and, when given `links`, the site's navigation (§5.3, props in §5.3.1). Until `apps/web` passes `links` (#311) it draws the app's own `nav` and `actions`, and the footer carries "Omat kilpailut" and "Seurat" (#190) |
| `BottomNav`, `ValikkoSheet`, `AccountMenu` | 3b | The parts of the navigation (§5.3.1). `PageShell` draws them; screens don't place them |
| `Button` | 0a, 2, 4b | `primary`, `secondary`, `accent`; slice 4b adds `text`, underlined and without a box, for a small action such as "Clear filters"; slice 2 adds an optional `description`, a `meta` line under the label that is the button's accessible description (the sign-in persona shortcuts). Slice 3 adds `danger` and `danger-outline`, and `disabledReason`: the button is disabled and the reason is shown under it as its description; slice 4d adds `secondary-on-navy`, the outlined button on a navy surface |
| `IconButton` | 0a | `plain`, `on-navy` |
| `Link` | 0a, 1, 3b | `inline`, `quiet` (as `inline`, in the colour of the text around it), `standalone`, `header`, `nav`, `footer`; slice 1 adds `card` (the title link that makes a whole card clickable) and `button` (a link that looks like a secondary Button, e.g. "Show past competitions"). Keeps `lang` and `hreflang`. Slice 3 adds `section`, a row of `SectionNav`, and slice 5 `action`, a standalone link with a 44 px target. Slice 3b adds `bar` and `barCurrent` (`BottomNav`), `row` (Valikko), `headerAction` (Haku), and `primary` and `accent`, which look like those Buttons. Slice 4d adds `tile` and `tileWarning`, a badge of `ClassTiles` that opens. `routerOptions.state` hands history state to the page it opens (slice 5). Slice 5b adds `back`, an `action`-sized link with room for the chevron, above a page title (BR-UI-014) |
| `StatusBadge` | 1 | `success`, `warning`, `error`, `neutral`, and from slice 5 `info` (a plain mark such as "Minä"): a decorative 8 px dot and the status text in the set's foreground colour, on white (BR-UI-009) |
| `Medal` | 6 | A placement as a 32 px circle with its number: gold, silver and bronze with a slight shadow for 1 to 3, flat grey for the rest. `label` ("3. sija") is read in place of the number; without it the medal is decorative |
| `StatTiles` | 6 | Key figures as tiles, a large value over its label, three to a row; `isWide` takes the whole row |
| `BarList` | 6 | Counts as horizontal bars, the largest one full, each with its label and number. The bars are decorative |
| `CountBadge` | 5, 9b | The number of things waiting for the reader. `outline` uses bold navy digits in a navy ring, with a compact `tab` version. `filled` uses white on navy, and `onNavy` uses `navy-800` on `sky-500`. Zero has no badge, and over 99 shows `99+`. Screen readers hear `label`, the full count in words. `showLabel` also makes the words visible in Valikko |
| `DateBlock` | 1 | Skewed −10°, 64 × 64 px on the phone and 80 × 72 px on the web; day in `section` size, month in `label` capitals. `navy` (`sky-200` month) for upcoming, `muted` (`on-navy-muted` month) for cancelled and past. Hidden from screen readers: the card states the date in text |
| `CompetitionCard` | 1 | Date block, name (struck through when cancelled), details line, `StatusBadge`, an optional warning line (e.g. missing publish requirements), chevron. The name is the link and covers the card; heading level set by the page |
| `Skeleton` | 3 | Placeholder bars while a page loads, announced once to screen readers |
| `NavigationProgress` | Site performance (#1066) | A thin bar along the top of the window while the next page is on its way, shown at once after a tap on a link. It lies over the page, so nothing moves. Screen readers hear `label` only if the wait passes half a second. `AppShell` draws it from the router's state; a form or list that loads in place has its own sign |
| `SetupChecklist` | 3 | What a draft still needs before publishing: done and missing items, missing ones linking to where they are filled in |
| `TextField` | 1 | React Aria TextField with a visible label above; `type` `text`, `search`, `email` or (slice 4) `tel`; optional leading icon; optional `description` (a hint below, read with the field) and `errorMessage` (shown below in `error-fg`, marks the field invalid and turns the border `error-fg`); `border-strong` 1.5 px border, 3 px radius, at least 44 px high Slice 3 adds `textBefore` and `textAfter` (fixed text or a unit inside the box, read with the field), `successText` (a check mark and a word, e.g. "YouTube"; hidden when there is an error, announced when it appears), `placeholder`, `labelHidden`, and `note` and `flag` after the label ("valinnainen"; the warning chip "Tarvitaan julkaisuun"), both part of the field's name. `Select`, `TextArea`, `RadioGroup`, `DateField`, `DateTimeField` and `BilingualField` take `note` and `flag` too |
| `Select` | 1 | A styled native `<select>` with a visible label and a chevron, same box as `TextField`. Slice 4 adds option groups and `describedBy`, for text elsewhere that is read with it. Native rather than React Aria's Select: it works in a plain GET form before JavaScript loads, the phone's own picker is the most usable one, and it adds no JavaScript. Optional `errorMessage`, as in `TextField`, linked with `aria-describedby`; `value` and `onChange` when the screen keeps the choice. Slice 3 adds an optional `description`. `labelHidden` leaves the label to screen readers only; use it only when the first option says what is chosen, e.g. "Kaikki alueet" in the front page's search |
| `FilterFields` | Front page look | A search form's extra fields: in the row with the search from `lg` up, and below it behind a button ("Rajaa") with a chevron, so the phone and a zoomed browser have them too (WCAG 1.4.10). A native `<details>`, so it opens without JavaScript; closed fields are still sent |
| `DateField` | 2 | A date typed as d.m.yyyy (both languages) in a text field with a visible label, `description` and `errorMessage` as `TextField`, and a button that opens React Aria's `Calendar` in a popover: month and year selects, previous and next month, weeks from Monday, the typed date selected. Typing is the fast way to a date decades back, so it is never replaced by picking; the calendar lists the years from `minValue` to `maxValue`, both required. For a date of birth `maxValue` is today in Finland from the app's injectable clock, passed down by the page's loader, never the browser's own date (developer-experience.md §5.5). Picking writes the date in the field and returns focus to the button. It validates nothing: the screen reads it with `isoFromFinnishDate` and the server decides. The screen passes the calendar's names from the message catalogue; month and weekday names follow `locale`. React Aria's segmented date input is not used: it changes an impossible date (29.2.2015) to another one and accepts a two-digit year |
| `TextArea` | 3 | As `TextField`, several lines (`rows`, default 3); the user can drag it taller |
| `Checkbox` | 3 | React Aria's checkbox with a 20 px box; label, box and row are the 44 px target; optional `description` and `errorMessage`. `isLabelHidden` keeps the label for screen readers, with a 44 px square target (slice 4d), and `isIndeterminate` shows a dash when some of what the box stands for is chosen. Slice 7 adds `labelDetail`, read after the label and not shown, for boxes with the same label such as each warning's "Accept" |
| `RadioGroup` | 3 | `list` (one under another), `pills` (side by side, wrapping), `tiles` (cards, two across from `md`) and, from slice 6, `pictures` (small cards with the picture over the label, as many across as fit and four from `lg`, for the avatar choice), each option with an optional `description` (read as its description) and a decorative `picture`. Arrow keys move and choose. The radio mark stays beside a picture, and `pictures` has a check mark in the corner, so the choice is never shown by colour alone |
| `Switch` | 6 | React Aria's switch for a setting that is on or off: the label at the start of the row, the switch at its end, the whole row the 44 px target, and an optional `description` that says what it does. The knob's place shows the state as well as the colour |
| `DateTimeField` | 3 | A `DateField` and a time box ("klo" 23.59) under one group label, with one error for both. Finnish time: `instantFromFinnish` turns the typed pair into the API's UTC instant (null for an impossible or skipped time; the earlier of a repeated hour) and `finnishFromInstant` turns it back |
| `BilingualField` | 3 | A Finnish and an optional English value of one text, side by side from `md`, as `TextField` or `TextArea`. Each input has its `lang`; the English one says it is optional and, while empty, what readers see instead. Only the Finnish one can be required |
| `TabNav` | 1, 3, 6 | Tabs that don't fit wrap to a new row, and a name wider than the window (large text) breaks inside its tab. `overflow="scroll"` (slice 3, the management pages) keeps one row that scrolls sideways and shows the current tab; public pages keep wrapping, so no tab is off screen (BR-UI-008). The bar is sticky in a window at least 30rem high (`tall:`) and scrolls away with the page in a lower one, such as 320 × 640 with 200 % text, where it would cover much of the window (WCAG 1.4.10). While it sticks, what takes focus scrolls clear of it (WCAG 2.4.11); a `FilterTable`'s sticky headings stick under it, however tall it is Slice 6 adds `isInContent`, for tabs that switch a part of a page, as on the private competitor record: they line up with that part, and opening one keeps the scroll position |
| `Notice` | 1, 3 | `info`, `warning`, `error`; `banner` or `block`. Slice 3 adds `size="compact"` (body-size title, an icon and a 4 px left edge, for forms, panels and dialogs), `actions`, and `isLive` for a notice that appears later: its live region is in the page first and the text follows 100 ms after, so that screen readers announce it (a server-rendered notice has its text at once). `isLead`, for the notice that opens a page: the title has a row of its own also on the web, and the `section` size on the phone |
| `Dialog`, `ConfirmDialog` | 3 | React Aria's modal dialog: a bottom sheet on the phone, a centred panel on the web with a navy top edge (red for `danger`). Focus is trapped and returns on close; Escape and the close button close it, a click outside does not. Its code is not loaded with the page but when a pointer or the focus is on a button; if that fails, the dialog closes again and the page stays (#1065). In a window at least 30rem high (`tall:`) the content scrolls between the heading and the actions; in a lower one the whole dialog scrolls, so that they don't leave the content without room (WCAG 1.4.10). Long read-only content, such as the guardian-removal confirmation, can opt into a keyboard-focusable scrolling area with `isContentFocusable`. A long word in an action breaks inside its button. `ConfirmDialog` is an `alertdialog` with Cancel and confirm buttons, and can require a name to be typed first (`typed`). Slice 9a adds `reason`, a required `TextArea`: confirming without it shows `missingText` on the field and moves the focus there, and `onConfirm` gets the trimmed text; and `confirmVariant`, e.g. a navy button in a red-edged dialog. Slice 3b adds `uppercaseTitle` (Valikko) |
| `Table` | 3 | A table with a caption and row headers from `md`; on the phone the same rows as a list. Slice 9a adds `from="lg"`, for a table of long columns, and `isTopAligned`. Sorting is added with the first screen that sorts. Slice 6 adds `phone` on a row: its own content on the phone, in place of the cells under one another |
| `FilterTable` | 4b | Rows that the reader filters, searches and sorts in the browser; all of them are in the server-rendered page. From `lg` a table: every column with `compare` sorts from its heading (a button; `aria-sort` on the sorted column), headings stick under the tab bar, following its height (at the top of the window when the bar scrolls away), a focused control in a row scrolls clear of the bar and the headings (WCAG 2.4.11), and the filters and the search are one row. Below `lg` a list of two lines per row (`item`: `title` and `titleEnd` in `text-athlete`, `detail` and `detailEnd` in `text-body`, `extra` for chips and row actions), and the search and one button that opens the filters and a sort choice. Parts that don't fit wrap; nothing is cut off. Each filter is a `Select`, and its choices may depend on the filters before it. The `summary` line is announced when it changes, has "Clear filters" while something is filtered, and no matches is said in the rows' place. A column without `compare` and with `isHeaderHidden` holds row actions. A `view` is the choice of which rows the table is about, e.g. a status: first among the filters, on the phone above the search; choosing clears the filters and takes that view's order; with a view the filters are three to a row. `isDense` narrows the cells of a table with many columns. Slice 4d: `givenChoices` sets the filters at first and again whenever it changes, e.g. from the page's address on Back, keeping the typed search and the order; a value that isn't offered is ignored. `initialState` and `onStateChange` let the screen put back the filters, search and order, e.g. on Back from a row's page. `selection` adds a checkbox to each selectable row and one that selects every row shown (indeterminate when some are), in the heading from `lg` and above the list below it; chosen rows are on `sky-50`. The screen holds the chosen keys and drops the ones that are gone or no longer selectable. The selection stays through filtering, searching and sorting, and a `SelectionBar` under the rows says how many are chosen and hidden, with the screen's `actions` on them. Without a selectable row there are no boxes |
| `SectionNav` | 3 | The sections of a long page as links, each with an optional warning mark and word, e.g. "puuttuu" |
| `ReadOnlyField`, `ReadOnlyNote` | 3 | A value on a surface box with its label, or "Ei asetettu"; the lock note of a section the reader may not change. Slice 5 adds `reason` on the field: the lock note under one value |
| `Avatar` | 3 | A picture, a ready-made avatar or initials: 40 px (`sm`) in the header, 44 px (`md`) in lists, 56 px (`lg`) in the avatar choice, 72 px (`xl`) beside the name on a person's page; decorative unless given a `label`. Slice 5 adds `tone="solid"`, navy, for a person's card and row. Slice 6 adds `avatar`, one of the ready-made avatars below, and `avatarBelt`, its belt colour, both as the API gives them |
| `ReorderableList` | 3 | A list whose order the user sets: Move up and Move down buttons (keyboard and screen readers; the focus stays on the moved row and the move is announced) and a handle that drags with a mouse or finger. Each row has its content and its own actions; on the phone the buttons are under the content. A row can give `expanded`, e.g. its edit form, which is shown in the row's place. The screen keeps the order and gets the new ids; while it saves, `isDisabled` leaves the buttons focusable (`aria-disabled`) but without effect |
| `ClassTiles`, `ClassLegend` | 4d | The weight classes of a category as a row of rounded badges that wraps: the weight with a small unit, and a number in its own rounded box. By `kind`: `count` (plain), `few` (amber edge and number), `none` (grey, "0") and `waiting` (a clock and the number waiting). Screen readers hear one sentence, `words`, in place of the weight and the number, so no kind is told by colour alone (BR-UI-009). Without a `badge`, e.g. in a draft competition, only the weight on `surface`. With `href` the badge is a link. `context` is read first, e.g. the category code. At least 44 px high. `ClassLegend` explains the badges once above the list, each with a decorative sample and its meaning in words |
| `HiddenField` | 1 | A hidden form value, for keeping page state in a GET form |
| `ActingFor` | 4 | A tinted line "label: name", e.g. "Ilmoittaja: Sanna Lehtinen": in whose name the task is done, or whose data is shown. Shown on every step where it applies |
| `PersonPicker` | 4 | A group of checkboxes under a question, one row per person: the name, a `details` line and an optional `mark` chip ("Jo ilmoitettu"), both read as the box's description. A mark doesn't disable the row, since a person may enter several categories (BR-REG-010); `isDisabled` does. `footer` is for a link such as "Add a child". `name` sends the chosen IDs in a form |
| `CategoryChooser` | 4 | A `Select` with the eligible categories first, in a group of their own when some are not eligible, and the proposal marked in the list and under it (BR-REG-008). The chosen category's `warnings` and `waitlistNote` show under it as compact warnings, in a live region that is read as the list's description; an ineligible category is never disabled (BR-REG-007). With `eligible: null` there are no groups. The screen builds the texts from the API's warning codes, and resets the weight class when the category changes. Accepting a warning is a `Checkbox` on the review |
| `ActionBar` | 4 | A task's buttons, the main one last, with an optional `summary` line. Below 1024 px it sticks to the bottom of the window, with the safe area, and the page passes `bottomNav={false}` to `PageShell`; focused fields scroll clear of it (WCAG 2.4.11). From 1024 px, and in a window under 30rem high, it ends the content. It is the last child of the content column that has the phone's 16 px side padding |
| `SelectionBar` | 4d | The navy bar of a selection, drawn by `FilterTable`: the number chosen (announced), an optional second line such as how many the filters hide, "Clear", which gives the focus to the count of rows, and after it the actions on the chosen rows, e.g. "Move to class…" (`accent`). It sticks to the bottom of the window while the list is on screen and rests after the last row, so it covers none, and what takes focus scrolls clear of it (WCAG 2.4.11); in a window under 30rem high it just follows the list. Below `lg` it takes the place of the bottom bar: the page hides that (BR-UI-011). As wide as the content column |
| `Steps` | 4 | The numbered steps of a task, skewed −10°: current navy with `aria-current="step"`, done `sky-500` with the hidden word for "done", coming ones outlined. Not links |
| `FileChooser` | 7 | A dashed `surface` area with a button that opens the file picker for several files, the `hint` of which to choose, and from `lg` the `dropHint` ("or drag the files here"), which also names the area. Files can be dropped or pasted on it; a dropped folder gives the files at its top. The screen picks the files it needs and says what is wrong with the choice |
| `InstructionList` | 7 | Things to do, in order: a large number, a bold title and an optional explanation, with a line above each. An `ol`, so screen readers get the number from the list. For progress through a task use `Steps` |
| `Card`, `CardRow` | 4 | A framed group: a heading on a `surface` band with `leading` (an avatar), `details` and a `note` (`success` or `muted`), then rows of title, details, `badge`, `actions` and content below. `emphasis` draws a navy frame (the review). For F4's per-person form, review, confirmation and My registrations. A row's buttons are named for the row |
| `PersonCard`, `PersonCardSection`, `PersonCardGrid` | 5 | A person the user is or acts for (F4 "My people"): initials, the name as a heading, a `details` line, a `badge` (`StatusBadge` chip: "Minä", the link type or a request's state) `links` (`action` links with a per-person accessible name) and a `footer` for a quiet action last on the card (a `text` Button, e.g. stepping down). Each `PersonCardSection`, under a rule, is one state: the text, an email `address` (the account's or the invited one; the screen passes it only when the API gives it), a muted `note` such as an expiry, `actions`, a `status` chip and a `message` announced when it appears. `PersonCardGrid` is a list, one, two (`md`) or three (`lg`) across. `Card` is for a group of rows under a heading band; this is one person |
| `PeopleSection`, `PeopleRow` | 5 | A heading over rows of people or clubs (F6 "Who can act for me", requests to decide): initials (`avatar`), name, `details`, `badge`, content, `actions`; `emptyText` when there are no rows; `explanation` on the section or a row says why an action isn't offered. `attention` frames a row that waits for the reader's decision |
| `PersonLinkRow` | 6 | A person in a list of links, e.g. a Haku result: the chosen avatar with its belt, or initials (`Avatar`, `solid`), the name, a `details` line (the clubs), an optional `badge` with a state under it (a request that waits for an answer) and a chevron, at least 56 px high. The name is the link and covers the row |
| `ClassResults` | 7 | The results of one class in the neutral shape of results-interface.md §3.2 (`results`), with every text from the app (`labels`, type `ResultsLabels`), `competitorHref` and `standingsPoints(match)`, the points of BR-RES-034 from the results code. Placements with medals, then by `structure`: a bracket with its repechage and bronze matches (BR-RES-008), pool tables and their matches (two pools also semi-finals and final), or the matches in number order (best of three, and unknown with a note; a bracket is never guessed, BR-RES-011). Without matches, placements only. Places and pool rows are never re-ranked. The page draws the title above it. `initialChoices` and `onChoices` carry the knock-out's view and round, so that the app can put them back |
| `PlacementList` | 7 | Placements with `Medal` and the place number, name (a link when the data gives `publicPageId`) and club; `isWide` two columns from `md`. Takes a `view` (`competitors`, `labels`, `competitorHref`), for the class cards of the results tab |
| `ClassCard` | 7 | A class on the results tab: a heading that is one link to the class (its name, e.g. the count of competitors, a chevron), over its `PlacementList`. Without placements it is only the heading, with `status`, a word such as "Kesken", before the count |
| `MedalTable` | 7 | Medals per club: rank, club, gold, silver and bronze under `Medal` headings, and the total ("Yht." below `lg`). A list with the same information where the room is under 16 rem. Rows are in the order given |
| `FoundList` | 7 | Competitors found by the results tab's search: `Medal` (a dash, with `noPlace` under the name, without a placement), name and club, and a link to the class |
| `ChipNav` | 7 | A row of rounded links that wraps, centred on the phone, for one of a few parts of a page that each have an address, e.g. the categories of the results. The current one is filled navy and has `aria-current="page"`; a `count` after the name, with the words for screen readers. At least 44 px |
| `ViewNav` | 7 | A segmented control of links, one skewed box, for two or three views of the same content that each have an address, e.g. Sarjat and Mitalitaulukko of the results. The current one is filled navy and has `aria-current="page"`. `ChipNav` filters within a view. At least 44 px |
| `MatchCard`, `MatchList`, `MatchLegend` | 7 | One match: blue above white, each with a filled or outlined bar down its left edge and the colour in words; the winner bold on `sky-50` with a check mark in a navy circle and "Voittaja", the loser muted, its link too. Both sides have their full score as on a scoreboard, ippons, waza-aris and yukos side by side (110) in a navy outline, also when it is 000. Penalties are small badges before it: S and the number of shidos in `warning`, H for hansoku-make in `error`. `MatchLegend` shows the same marks with their terms. Without score data, or after a walkover, there is no score. The line under them has the match number, how it was won and the time. A fought match without a button is itself a stop for the Tab key (AC-RES-011). A scheduled match has a dashed border, an ongoing one a `success` border and the live dot, both with the state in words. `isCompact` in a bracket: no scores, and a finished match is a button that opens them in a `Dialog`, `next` gives a side its chevron, `isArrived` the ring, until the focus moves on. `isVoid` in a pool for a match that isn't counted |
| `Bracket` | 7 | A knock-out round by round (a choice of round groups; on the row of each competitor, a chevron to their next match, which then has a ring; none after their last) or as a chart of columns joined by lines, where the way of those who can still win, in the end of the winner, is a thicker navy line and the final has a navy heading and edge, with the repechage as one bracket to each bronze match; a bye is a dashed stub in the chart and a disclosure of names round by round, and each repechage round is named by its number. A repechage that forms no brackets is listed under those rounds, the bronze matches last, chosen with a segmented control. Until then the phone shows the rounds and the web the chart, by style sheet, so that the server-rendered page is right. The chart scrolls sideways in a focusable region |
| `PoolTable` | 7 | Who met whom, with rank (a dash, read out as no place, without one), wins and standings points in the order given; a winning cell holds the points. A pool alone on the web is only as wide as its results need, with the key (what the cells hold, the points of a win, the order) beside it; otherwise the key is under the tables. On the phone the clubs are read out but not shown. Scrolls sideways when narrower than its columns; in a room under 16 rem, as on a narrow phone with very large text, the same is a list |

**Icons:** Lucide (ISC), imported through `packages/ui` only.

**Ready-made avatars** (chosen by Markus, 25.12.2026; `BR-REC-007`, `BR-REC-022`): five original drawings in `AvatarPicture.tsx`, covered by the repository's licence. Nothing is copied or traced, and nothing shows an existing character. The belt is a parameter, so each avatar comes in all seven belt colours. The name is what `avatar:<name>` stores and never changes. The texts are under `avatar` in the app's translations; a label says both, e.g. "Kettu, vihreä vyö".

| Name | Finnish | English |
|---|---|---|
| `gi` | Judopuku | Judo gi |
| `short-hair` | Judoka, lyhyet hiukset | Judoka with short hair |
| `ponytail` | Judoka, poninhäntä | Judoka with a ponytail |
| `fox` | Kettu | Fox |
| `bear` | Karhu | Bear |

### 5.1 Component catalogue

A local-only page, `/_dev/ui`, shows every component in every state, in Finnish and English, on phone and web widths. `/_dev/ui/yllapito` is its page of the administration (slice 9a): a `PageShell` of its own as an Administrator sees it, with all five header tabs; `?nimi=pitka` gives the account a long name. Its route's `handle.ownFrame` makes the app draw no frame around it. Agents and reviewers check it before building something new. It is refused in staging and production, like the other development features (BR-DEV-005). Its class results are the made-up ones of the package's tests, exported as `@judokisa/ui/results-fixtures`: an entry point for the catalogue and tests only, never for a product page.

The web server reads `JUDOKISA_ENV` (`local`, `preview`, `staging`, `production`; a built server without it counts as `production`) and `JUDOKISA_DEV_UI_CATALOGUE` (`on` or `off`; on by default locally and in preview stacks). With the catalogue `on` in staging or production the server does not start, and the error names the setting (AC-UI-007).

### 5.2 How CI keeps styling in packages/ui

The design-system lint rules live in `packages/ui/eslint/` and apply to every file in `apps/` and `packages/` outside packages/ui:

| Rule | Refuses |
|---|---|
| `design-system/no-style-values` | Colour literals (`#16447E`, `rgb()`, `hsl()` …), `font-family`, Tailwind arbitrary values (`text-[#16447E]`, `p-[13px]`, `[color:red]`, `w-(--x)`), and inline `style` that sets colour, size, spacing or font, or that lint can't read (BR-UI-002) |
| `design-system/no-raw-interactive` | Raw `button`, `input`, `select`, `textarea` and `dialog`, naming the component to use (BR-UI-003) |
| `design-system/no-stylesheet` | Any style declaration in a CSS file; an app's style sheet only imports `@judokisa/ui/styles.css` (BR-UI-002) |
| `no-restricted-imports` | Importing `lucide-react`, React Aria, Tailwind or the fonts directly instead of through `@judokisa/ui` |

The contrast test (`packages/ui/src/contrast.test.ts`, AC-UI-003) checks every pair in `packages/ui/src/contrast-pairs.ts`. A component that puts a token on a new background adds the pair there.

### 5.3 Navigation

**Approved** (Markus, 22.12.2026), after slice 3b built and tested it (AC-UI-008 to AC-UI-010). The rest of this file is still Draft. Q110, Q111 and Q115 are confirmed (decision-log.md); Q112 is still an open working assumption.

Decided in Q109; the model and its reasons are in [ux-brief.md §3b](ux-brief.md#3b-navigation), the screens in [design/navigation-prototype.html](design/navigation-prototype.html) (`reference/NAV-*.png`).

| Part | Phone and tablet (below 1024 px) | Web (1024 px and up) |
|---|---|---|
| Header | Logo; Back on subpages, an arrow whose accessible name says where it goes. While the bottom bar is hidden, a Valikko button at the right; otherwise no links and no language switch | Logo; Kilpailut, Seurat, Materiaalit and Omat, the same for every visitor; after them Ylläpito for those who may open it; Haku; language; account button (signed in) or Kirjaudu |
| Back | In the header | On subpages, a link above the page title: a left chevron and the name of the page it goes to, e.g. "‹ Omat" (BR-UI-014) |
| Bottom bar (`BottomNav`) | Fixed at the bottom: Kilpailut, Haku, Omat links and the Valikko button, icon above label (`label` size). Active item: `navy-600` text and a 4 px `sky-500` marker on top; others `muted`. 64 px plus `env(safe-area-inset-bottom)`; pages get the same bottom padding | Not shown |
| Valikko | `Dialog`'s phone sheet titled "Valikko": public links that are not in the bar; the user's name and personal links; "Tehtävät" (competitions the user is staff of, then "Kaikki tehtävät"); the language switch; Kirjaudu ulos, or Kirjaudu and Luo tili | Not shown: its public links are in the header, its personal links and tasks in the account menu |
| Account menu | — | React Aria `Menu` in a `Popover` under the account button: name and role, personal links, "Tehtävät" as in Valikko, Kirjaudu ulos |
| Footer | One link: "API-dokumentaatio" (features/open-api.md `BR-API-031`, Q217). No other navigation links | As on the phone |

The links come from **one list** in `apps/web` (label, address, section, who sees it), which `PageShell` draws as the bar, Valikko, the header and the account menu. A feature adds its link to the list, never to the bar.

**The personal links** are Ilmoittautumiset, Henkilöt and Omat tiedot (Q144). Omat is in the bar and the web header, so it is not repeated in the menus. "Kuka voi toimia puolestani" and the account page are reached from Omat.

On Omat, a signed-in person's greeting has their chosen avatar and current belt beside it, or their initials if they have no avatar. The greeting is the page heading and the avatar beside it is decorative.

**Omat's groups** (Q144, mockup [design/omat-navigation-mockup.html](design/omat-navigation-mockup.html)), in this order on the phone; on the web the first two are in the left column:

| Group | Contents |
|---|---|
| Ilmoittautumiset | The next registrations and "Kaikki ilmoittautumiset" |
| Tehtävät | The upcoming tasks and "Kaikki tehtävät". Only past tasks: "Ei tulevia tehtäviä." and the link. Manages nothing: no group |
| Henkilöt | Each person the user acts for, linking to their profile; "Kuka voi toimia puolestani" with the number of requests to decide; "Kaikki henkilöt" |
| Tili | Omat tiedot; Kilpailuhistoria (the private competitor record, slice 6); Kirjautuminen (the account page) |

On the phone Henkilöt and Tili appear once the tasks have loaded or failed, so that no row moves under the user's finger. On the web they are in their own column and don't wait.

**Which item is active** (Q110, confirmed): every page names its section. Public pages (the front page, a competition's public tabs, clubs, materials) are Kilpailut; search is Haku; personal and management pages are Omat; administration pages are Ylläpito. While Valikko is open, its button is the active one.

**When the bar is hidden:** on the video page; while a task shows its own action bar at the bottom (a page passes `bottomNav={false}`); and when the viewport is under 30rem high (a phone on its side, a large zoom). Then the phone header shows the Valikko button, so every link, the language and sign-out stay reachable (WCAG 1.3.4 Orientation, 1.4.10 Reflow). Modal dialogs and sheets cover the bar.

**Valikko opened from the header** also lists Kilpailut, Haku and Omat: the bar is hidden then, so Valikko is the only way there (BR-UI-011). Opened from the bar it lists none of them.

**Signed in or out, the bar and the web header links are the same,** so the server-rendered, cached page is right for every visitor (ADR-0007). Only the web account button changes once the session is restored in the browser, and it keeps its width so nothing moves. For those who may open the administration, Ylläpito then appears too, last in the row, so the other links stay in place.

**Ylläpito** (Q190, slice 9a) is the section of the administration pages (features/admin.md BR-ADM-017). The bottom bar keeps its four items for everyone, and on admin pages none of them is the current one. On the phone Ylläpito is a group of its own at the top of Valikko; its row is the current one on every admin page, as the header's tab is. The account menu doesn't list it. Its views get a sub navigation (`TabNav`, `overflow="scroll"`) under the header when there is more than one, unlike Omat, which has none (Q144). `PageShell` places the tabs above the desktop Back link. `apps/web` supplies Käyttäjät and Pyynnöt when the signed-in person may open the administration (BR-ADM-017).

**Waiting tasks in Ylläpito** (BR-ADM-020, slice 9b): a `CountBadge` sits beside the existing web header link and over the Valikko icon in the bottom bar. For an Administrator the phone header Valikko button reserves the same slot for the icon and the badge, inside the button. The badge takes the icon’s place while there are tasks to count, so even “99+” fits without moving the label. The Valikko row shows the full count in words on the same line where there is room. Each placement uses the space already around the navigation content. A `TabNav` item with `count` reserves a badge slot even at zero, so the tabs stay in place as the number changes. The developer catalogue's Ylläpito page demonstrates the placements at 0, 2 and 112, with switches for the bottom bar and the notice of a test site. The browser reads the count once an active Administrator's session is restored, again on page arrival or return, and after a decision. A failed read clears the badges. Omat shows a compact informational `Notice` below the greeting, with a link for each kind of waiting task. The content below it is shown after the count arrives, fails, or takes one second. A response after that deadline can update navigation badges, but does not insert a notice into the visit already shown.

**Five tabs on the web:** from 1024 to 1151 px the gaps are narrower. The account button is 216 px wide where there is room, and otherwise takes what the tabs leave; under 176 px it shows the avatar and chevron only, and the name stays its accessible name (Q194). Its width never depends on its content, so nothing moves when the session is restored.

#### 5.3.1 Components and their props

`PageShell` takes the navigation as props and draws every part of it.

| Prop | What it is |
|---|---|
| `links` | The one list: `{ label, href, section, who, main? }`, in the order shown. `section` is `competitions` (public: Valikko's first group and the web header), `search` (Haku), `personal` (the person's own group of Valikko and the account menu; with `who: "everyone"`, Omat, also in the web header), `tasks` (under Tehtävät, after the competitions: "Kaikki tehtävät") or `admin` (Ylläpito, at most one link: last in the web header and Valikko's first group). `who` is `everyone`, `signedIn` or `administrators` (those whose session has `mayAdminister`). `main` marks Kilpailut, Haku and Omat, the bar's three links: Valikko lists them only when opened from the header, the account menu never |
| `section` | The page's section, which marks the active item |
| `currentHref` | The page's address as the links give it. It marks the header link, Valikko row or menu item of the page itself; without a match the header marks the section's page |
| `session` | `{ state: "signedOut", signInHref, createAccountHref? }` or `{ state: "signedIn", name, role?, picture?, tasks?, mayAdminister?, onSignOut }`; `tasks` are `{ label, href, detail }`. Left out where nobody can sign in. A server-rendered page passes `signedOut` |
| `language` | `{ current: { lang, label }, other: { lang, label, short, switchLabel, href } }` |
| `labels` | `menu`, `closeMenu`, `tasks`, `language`, `signIn`, `createAccount`, `signOut`, from the message catalogue |
| `navLabel` | The accessible name of the bar and the header's links |
| `back` | `{ href, label, arrowLabel, arrowOnly?, state? }` on a subpage: Back in the phone header and above the title on the web. `label` is the name of the page it goes to, `arrowLabel` the phone arrow's accessible name ("Takaisin: Omat"). `arrowOnly` on a page whose breadcrumb is its way back on the web: the competition page and its management |
| `bottomNav` | `false` on the video page and in a task with its own action bar |
| `siteNotice` | `{ title, text }`: a narrow `warning` strip above the header of every page, for what is true of the whole site. Only for a test site with made-up data (staging and PR sandboxes). A labelled landmark, after the skip link |
| `subNavigation` | Shared tabs immediately below the header and above the desktop Back link and page content |
| `adminCount` | `{ count, label, menuLabel }`, the number waiting and the full count in words. `menuLabel` names Ylläpito from either Valikko button. The count takes effect only when the admin link is visible |

Valikko closes when a link in it is followed. The page leaves room under its footer for the bar, and what takes focus scrolls clear of it (WCAG 2.4.11). On a phone with a home indicator the safe area applies only when the app's viewport meta has `viewport-fit=cover`.

### 5.4 The API documentation viewer

The page `/api-docs` (features/open-api.md §5, slice 8f) shows the API's description with a ready-made viewer, Scalar (Q217). It is the only exception to building screens from `packages/ui`:
- **The exception covers only what the viewer draws itself:** its elements, layout and type sizes don't come from `packages/ui`. `BR-UI-001` to `BR-UI-004` and `BR-UI-008` don't apply to them, so the check of `AC-UI-006` leaves its texts out. The page itself still must not scroll sideways.
- **Everything around the viewer follows this file:** the page shell, heading, texts, notices, buttons and links.
- **The viewer's colours and fonts are set from our tokens** through its CSS variables, without colour literals. That also fixes its default colours, some of which have too little contrast.
- **The other rules apply to the viewer too:** WCAG 2.2 AA, no third-party requests (`BR-UI-006`) and reduced motion (`BR-UI-007`). It is shown in light colours only, as the rest of the site.

## 6. Following the UX brief and the prototype

1. **Every UI issue names its flow** (F1–F10) and the prototype screen it builds. The seed uses the same sample data as the prototype, so the two can be compared directly.
2. **Reference screenshots:** a script captures prototype screens at 390 px and 1440 px widths into `design/reference/`. The screens of each slice are captured before that slice starts.
3. **A PR that changes a screen** attaches screenshots of our version at the same widths, from the local stack.
4. **The review agent compares them** ([review priorities](../REVIEW.md#priorities)):
   - breaking a UX brief §3 principle is **P1**: for example no "acting for" indicator, blocking where the brief says warn, a keyboard dead end or a touch target under 24 px;
   - looking different from the prototype without a reason given in the PR is **P2**.
5. **When the prototype and the specs disagree, the specs win.** The difference goes to open-questions.md, not silently into the code.
6. **The prototype's development shortcuts become real development features:** sign-in shortcuts (developer-experience.md §5.4) and the "simulate 18th birthday" button (the settable clock, §5.5). Its other prototype-only behaviour, such as code 123456 always working, is not copied.

## 7. Business rules

| ID | Rule | Source |
|---|---|---|
| `BR-UI-001` | Colour, font, font size, radius, shadow and spacing values are defined only in `packages/ui/src/tokens.css`. Tailwind's default theme is reset, so only these tokens exist | Section 3 |
| `BR-UI-002` | Code outside `packages/ui` contains no colour literals (hex, `rgb()`, `hsl()`), no `font-family`, no Tailwind arbitrary values and no inline `style` that sets colour, size, spacing or font. CI lint fails on any | Section 3 |
| `BR-UI-003` | Code outside `packages/ui` uses its components for interactive elements; it doesn't use raw `button`, `input`, `select`, `textarea` or `dialog` elements | §7 Accessibility |
| `BR-UI-004` | A screen that needs something the design system lacks adds the token or component to `packages/ui`, and to section 4 or 5 of this file, in the same PR | Section 1 |
| `BR-UI-005` | Every text and background token pair that the components use meets WCAG 2.2 AA: 4.5:1 for normal text, 3:1 for large text and for control outlines and focus indicators. `sky-500` and `disabled` are never used for informative text on white | §7 Accessibility; ux-brief §3 |
| `BR-UI-006` | Fonts, icons and styles are served from Judokisa's own origin. Pages make no request to a third-party font or style service | §7 Privacy by Design |
| `BR-UI-007` | Motion stops or is replaced when the user prefers reduced motion. Skewed shapes keep text upright, and the clickable area is at least 44 × 44 px | §7 Accessibility; ux-brief §3 |
| `BR-UI-008` | User-visible text comes only from the Finnish and English message catalogues. Layouts allow Finnish labels 40 % longer than English without clipping, at 320 px width and at 200 % text size | §4.15; ux-brief §3 |
| `BR-UI-009` | Status is never shown by colour alone: badges carry text, medals carry the place number, and the followed highlight carries a star | §7 Accessibility |
| `BR-UI-010` | The component catalogue `/_dev/ui` exists only locally and in preview stacks | Section 5.1; BR-DEV-005 |
| `BR-UI-011` | Below 1024 px every page shows the bottom bar with Kilpailut, Haku, Omat and Valikko, whether or not the visitor is signed in. It is hidden only on the video page, while a task shows its own action bar, and when the viewport is under 30rem high; then the header shows the Valikko button, so navigation is always reachable | Section 5.3; ux-brief §3b; Q109; §7 Accessibility |
| `BR-UI-012` | The bottom bar holds only those four items. The menus are drawn from one list of links: the public pages, the personal pages used most, and the administration for those who may open it. Every other personal page is linked from Omat, or from a page that Omat links to | Section 5.3; Q109; Q144 |
| `BR-UI-013` | The bottom bar is a `nav` landmark that marks the active item with `aria-current="page"`. Valikko and the account menu are reached and closed by keyboard; Valikko keeps focus inside while open and returns it to its button when closed | §7 Accessibility; section 5.3 |
| `BR-UI-014` | Every subpage has a link to the page above it: an arrow in the phone header, and on the web a link above the title with that page's name. It goes to the page above, not to the previous page in the browser's history. A competitor's public page has several pages above it: opened from a list of this site (a competition's Tulokset tab, a class page, its competitor list or a private record), Back leads to that list, named after it, with what the reader had chosen there (category, search, filters, bracket or rounds view); opened in any other way, also from Haku, by its address or in a new tab, it leads to Haku | Section 5.3; Q144; Markus, 26.12.2026 |
| `BR-UI-015` | Omat shows its links in the groups of section 5.3. A group that can't apply to the user is left out. Tehtävät includes Uusi kilpailu for active, signed-in accounts with `competition.create` or `competition.create_kv`, even when they have no competition tasks | Section 5.3; Q144, #742 |

## 8. Acceptance criteria

### `AC-UI-001` — Colour literal outside the design system fails CI

Verifies: `BR-UI-001`, `BR-UI-002`

```gherkin
Given a competition page component outside packages/ui
When it uses the class "text-[#16447E]" or an inline style with color "#16447E"
Then lint fails and names the file and the rule
When it uses the class "text-navy-600"
Then lint passes
```

### `AC-UI-002` — Raw interactive elements are refused

Verifies: `BR-UI-003`

```gherkin
Given a screen outside packages/ui renders a plain "button" element
When lint runs
Then it fails and points to the Button component
```

### `AC-UI-003` — Token contrast

Verifies: `BR-UI-005`

```gherkin
Given the token pairs used by the components in packages/ui
When the contrast test runs
Then every text pair is at least 4.5:1, or 3:1 for large text
And every control outline and focus indicator is at least 3:1 against its background
```

### `AC-UI-004` — No third-party requests

Verifies: `BR-UI-006`

```gherkin
When a visitor opens the calendar and Tampereen Talvijudo 2026 on the local stack
Then every request the page makes goes to Judokisa's own origin
```

### `AC-UI-005` — Reduced motion

Verifies: `BR-UI-007`

```gherkin
Given the browser reports that the user prefers reduced motion
When the component catalogue shows the live indicator
Then the dot does not pulse
```

### `AC-UI-006` — Finnish labels fit

Verifies: `BR-UI-008`, `BR-UI-009`

```gherkin
Given the language is Finnish and the width is 320 px with text at 200 %
When a visitor opens Pohjoisen Judokisat 2027
Then no text is clipped or overlaps
And the "full" state shows its text, not only the warning colour
```

### `AC-UI-007` — Catalogue only in development

Verifies: `BR-UI-010`

```gherkin
Given the web server configured for staging
When it starts with the component catalogue enabled
Then start-up fails with an error naming the setting
```

### `AC-UI-008` — The bottom bar is the same signed out

Verifies: `BR-UI-011`, `BR-UI-012`, `BR-UI-013`

```gherkin
Given a visitor who is not signed in, on a 390 px wide screen
When they open the front page
Then a navigation landmark at the bottom shows Kilpailut, Haku, Omat and Valikko
And Kilpailut is marked as the current page
When they choose Omat
Then Omat is marked as the current page and invites them to sign in
```

### `AC-UI-009` — Valikko by keyboard

Verifies: `BR-UI-013`

```gherkin
Given Sanna Lehtinen is signed in, on a 390 px wide screen
When she opens Valikko with the keyboard
Then focus moves into Valikko and stays there while it is open
And Valikko lists her personal links and "Lahden Marraskuun Judo 2026" under Tehtävät
When she presses Escape
Then Valikko closes and focus returns to the Valikko button
```

### `AC-UI-010` — The bar steps aside, navigation stays

Verifies: `BR-UI-011`, `BR-UI-013`

```gherkin
Given a visitor on a 390 px wide screen
When they open the video page of Lahden Marraskuun Judo 2026
Then the bottom bar is not shown
And the header has a Valikko button that opens Valikko
When they open the front page on a screen 844 px wide and 390 px high
Then the bottom bar is not shown
And the header has a Valikko button that opens Valikko
```

### `AC-UI-011` — The menus list shortcuts, not Omat itself

Verifies: `BR-UI-011`, `BR-UI-012`

```gherkin
Given Leena Virtanen is signed in and Espoon Kevätjudo 2027 is ahead
When she opens the account menu on a 1440 px wide screen
Then it lists Ilmoittautumiset, Henkilöt and Omat tiedot
And under Tehtävät "Espoon Kevätjudo 2027" and "Kaikki tehtävät"
And it doesn't list Omat, "Kuka voi toimia puolestani" or the account page
When she opens Valikko from the bottom bar on a 390 px wide screen
Then it lists the same personal links and tasks, and not Kilpailut, Haku or Omat
When she opens Valikko from the header on a page without the bottom bar
Then it also lists Kilpailut, Haku and Omat
```

### `AC-UI-012` — A subpage leads back to the page above it

Verifies: `BR-UI-014`

```gherkin
Given Sanna Lehtinen is signed in, on a 1440 px wide screen
When she opens Eetu Lehtinen's profile from a link
Then a link "Henkilöt" is above the title
When she follows it
Then Henkilöt opens, with a link "Omat" above its title
When she follows that
Then Omat opens, with no such link
And on a 390 px wide screen the same pages have Back in the header, and no link above the title
```

### `AC-UI-013` — Omat shows the groups that apply

Verifies: `BR-UI-015`

```gherkin
Given Sanna Lehtinen is signed in
When she opens Omat
Then Henkilöt lists Eetu and Iida, each linking to their profile
Given Aino Koskinen is signed in and Tiina Koskinen's guardian request is waiting for her
When she opens Omat
Then there are the groups Ilmoittautumiset, Henkilöt and Tili, and no Tehtävät
And "Kuka voi toimia puolestani" shows that one request is waiting
Given Leena Virtanen is signed in and Espoon Kevätjudo 2027 is ahead
When she opens Omat
Then Tehtävät lists Espoon Kevätjudo 2027 and links to "Kaikki tehtävät"
Given Kaisa Nieminen is signed in and has no competition tasks
When she opens Omat
Then Tehtävät shows "Uusi kilpailu" and "Ei tulevia tehtäviä."
And "Uusi kilpailu" opens the competition creation form
```

## 9. Notifications

None. Email templates use the same tokens, through features/notifications.md (Planned).

## 10. Audit, privacy and logging

Self-hosted fonts and icons mean that loading a page sends no visitor data to a third party (BR-UI-006).

## 11. Edge cases

- **Long Finnish words** ("Ilmoittautumisaika"): use hyphenation (`hyphens: auto` with `lang="fi"`) and wrapping, never truncation, for headings and labels.
- **Windows high-contrast mode:** use system colours for focus and borders (`forced-colors`).
- **Missing translation:** shows the English text and fails the translations check in CI; never shows a message key.
- **Prototype ranges** (section 4): one value per token is fixed in slice 0a.

## 12. Open questions

- Q112: whether the bottom bar hides while scrolling down.
