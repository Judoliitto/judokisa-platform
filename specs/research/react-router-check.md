# React Router v8 check on the calendar page

| | |
|---|---|
| **Status** | Draft (results of the slice-0a check, #9) |
| **Related** | [ADR-0007](../adr/0007-language-and-frontend.md), [operations.md §3](../operations.md#3-service-levels), [developer-experience.md §5.2](../developer-experience.md#52-debugging), Q94 |
| **Sources** | Local measurements on 20.12.2026 against `main` at `ff2b332` (walking skeleton from #8, 7 seeded competitions, 4 published) |
| **Last updated** | 20.12.2026 |

ADR-0007 chose React Router v8 in framework mode and asked for a check in slice 0. This file records the part that can be measured locally on the calendar page (F1). The sign-in screen (F3) is measured in slice 2, and the CloudFront, Lambda Web Adapter and cold-start part in slice 0b.

**Result: no blocker to React Router v8.** The calendar meets the operations.md §3 page-speed targets on throttled mobile 4G with a wide margin, axe finds no violations, the keyboard walk-through works, and hot reload and breakpoints work in both server and browser code. Three bugs were filed (§6); none needs a framework decision.

## 1. Setup

| | |
|---|---|
| Machine | Apple Silicon Mac, macOS, Node.js 26 |
| Framework | `react-router` 8.5.5, `@react-router/dev` 8.5.5, React 19.3.1, Vite 8.4.4 |
| **Production build** | `pnpm --filter @judokisa/web build`, served with `react-router-serve` (its compression middleware sends gzip) and `NODE_ENV=production`; API from `apps/api` against a local PostgreSQL seeded with `pnpm db:seed` |
| **Development server** | `react-router dev` with `node --inspect`, as `apps/web`'s `dev:debug` script |
| Browser | Chromium 1260 (Chrome for Testing) from Playwright 1.66.1, headless |
| Tools | Lighthouse 13.9.1 (Apache-2.0), axe-core 4.14.1 (MPL-2.0). Both were run from a scratch folder, not added to the repository; as development tools both licences pass developer-experience.md §5.7 |

Every number below says which build it comes from. Targets in operations.md §3 are about production, so those are measured on the production build.

## 2. JavaScript sent for the calendar page (starting budget)

**Production build.** The scripts the browser loads for `/` (the same files for `/en`), from `build/client/assets`, compressed at the highest level as CloudFront or the server would send them:

| File (role) | Raw | gzip | Brotli |
|---|---:|---:|---:|
| `entry.client` (React DOM client, hydration) | 213.5 KiB | 66.1 KiB | 57.6 KiB |
| `jsx-runtime` (React, React Router) | 122.4 KiB | 39.5 KiB | 34.9 KiB |
| `locale` (React Aria for the `Link` component, both message catalogues) | 45.6 KiB | 15.4 KiB | 13.9 KiB |
| `react` (use-intl) | 37.6 KiB | 11.3 KiB | 10.1 KiB |
| `root` (page shell) | 11.9 KiB | 4.8 KiB | 4.3 KiB |
| `react-dom`, `home`, small `locale` chunk | 5.7 KiB | 2.3 KiB | 2.0 KiB |
| **Total** | **436.6 KiB** | **139.5 KiB** | **122.8 KiB** |

Lighthouse counted 144.8 KiB of script transferred (gzip from `react-router-serve`, with headers).

**Starting budget: 140 KiB gzip / 123 KiB Brotli** of JavaScript for the calendar page. The performance budget in CI (operations.md §6) starts from here. Recommendation: fail when a public page's JavaScript grows by more than 10 % over the recorded budget, and raise the budget only in a pull request that says why.

What the budget is made of, and what to watch:

- **The framework is most of it.** React DOM, React and React Router are about 96 KiB of the 123 KiB Brotli. This is the "larger runtime" ADR-0007 accepted; it is a fixed cost and does not grow with pages.
- **Both languages' messages ship on every page** (in the `locale` chunk). They are about 4 KiB raw today; as slices add texts, loading only the page's language becomes worth doing.
- **React Aria ships for one link component.** About 14 KiB Brotli for the public shell. Fine now; worth a look if public pages stay link-only.
- The page works without JavaScript: the server-rendered HTML already lists the competitions, and JavaScript only takes over navigation.

## 3. Lighthouse, mobile, throttled 4G

**Production build.** Lighthouse 13.9.1 defaults for mobile: simulated throttling at 150 ms round trip, 1.6 Mbit/s down, 750 kbit/s up and 4× CPU slowdown ("slow 4G", harsher than typical 4G), Moto G Power screen. Three runs per page; the numbers were the same within a few milliseconds.

| Measure | Target (operations.md §3) | `/` | `/en` |
|---|---|---|---|
| Largest Contentful Paint ("main content") | ≤ 2.5 s | 0.75 s | 0.75 s |
| Response to a tap (Total Blocking Time; max potential first input delay) | ≤ 200 ms | 0 ms; 16 ms | 0 ms; 16 ms |
| Layout jumps (Cumulative Layout Shift) | none | 0.000–0.001 | **0.058** (#34) |
| First Contentful Paint | — | 0.8 s | 0.8 s |
| Time to Interactive | — | 0.8 s | 0.8 s |
| Performance score | — | 100 | 100 |
| Accessibility / Best practices / SEO | — | 100 / 96 / 90 | 100 / 96 / 90 |

Interaction to Next Paint needs real user input, so the lab stand-ins above (Total Blocking Time and max potential first input delay) are used for "response to a tap"; real-user INP comes with analytics level 1.

Findings:

- **The English page jumps once on a phone** (#34). When the web fonts arrive, the intro paragraph re-wraps and moves the calendar down. Lighthouse measures 0.058; Chromium's layout-shift observer at 390 px measures 0.081. Both are under the Core Web Vitals "good" limit of 0.1, but §3 says "no layout jumps". Q94 has since set the gate at that limit.
- **Best practices 96:** `/favicon.ico` answers 404 and logs a console error (#36).
- **SEO 90:** no meta description (#36); slice 1 adds it with the link-preview tags.
- **Unused JavaScript, about 61 KiB:** code React Router and React load for features the calendar doesn't use yet. Not a problem at a 0.75 s LCP; it is part of the budget above.
- Server rendering took about 35 ms per request locally (calendar loader calling the API, which reads PostgreSQL).

A Lighthouse CI configuration is not added here: the §6 gate runs against the preview stack, which arrives in slice 0b. These settings (mobile, simulated throttling, the targets above) are the ones to use there.

## 4. Accessibility

**Production build**, Finnish and English, at 390 px and 1440 px.

**axe-core 4.14.1**, rules tagged WCAG 2.0 / 2.1 A and AA, WCAG 2.2 AA and best practice: **0 violations**, 33 passed checks and 0 needing review on each of the four pages.

**Keyboard walk-through** (Tab from the top of the page):

| Width | Focus order |
|---|---|
| 390 px | Skip to content → Judokisa, front page → language switch → end of page |
| 1440 px | Skip to content → Judokisa, front page → Competitions (main menu) → language switch → end of page |

- Every focused link shows a 2 px solid outline.
- "Skip to content" with Enter moves focus to `<main id="main">`.
- The language switch works with Enter and keeps focus order the same in English.
- The competition list itself has no focusable items yet; slice 1 makes each competition a link.

The screen-reader walk-through of a form belongs to the sign-in screen (F3) and is done in slice 2.

## 5. Local development loop

**Development server**, as `apps/web`'s `dev:debug` script, against the local API.

| Check | Result |
|---|---|
| Hot reload, browser code | Changing a Finnish message showed the new text in about 0.1–0.2 s without a full page reload (page state kept) |
| Hot reload, server code | Changing the calendar loader showed the new data in about 0.1 s without a full reload; a fresh request got the new server-rendered HTML |
| Breakpoint, server code | Through the Node inspector: a breakpoint in the calendar `loader` paused on the next request. The module carries an inline source map with the original `home.tsx`, so an editor shows the source as written |
| Breakpoint, browser code | Through Chromium DevTools: `/src/routes/home.tsx` is served with an inline source map to the original; a breakpoint in the `Home` component paused on a client-side navigation |

Finding: **`pnpm dev` starts the web app without a debugger** (#35). Its `dev` script doesn't pass `JUDOKISA_INSPECT_PORT`, so nothing listens on 9229 as developer-experience.md §5.2 and `.vscode/launch.json` expect. `dev:debug` is the workaround.

The production client build has no source maps. That is the usual default; whether to upload source maps for error reports is decided with error reporting.

## 6. Blockers and issues

**No blocker to React Router v8 was found.** ADR-0007 stands. What is still open for the ADR's check:

- CloudFront and Lambda Web Adapter: streaming responses, cold start, cache headers, `/api` on the same origin (slice 0b).
- The sign-in screen's size, Lighthouse and screen-reader walk-through (slice 2).

Issues filed from this check:

| Issue | Priority | Summary |
|---|---|---|
| #34 | P2 | The English calendar jumps once when the web fonts load on a phone (CLS 0.058–0.081) |
| #35 | P2 | `pnpm dev` starts the web app without a debugger on 9229 |
| #36 | P3 | Favicon 404 and no meta description on the calendar |
