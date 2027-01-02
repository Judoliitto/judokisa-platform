# ADR-0007: Language, rendering and frontend framework

| | |
|---|---|
| **Status** | Accepted (19.12.2026): TypeScript on Node.js; server rendering for public pages only, signed-in screens in the browser; React Router v8 in framework mode. Confirmed by a one-day check in slice 0 |
| **Date** | 19.12.2026 |
| **Decider** | Markus Paasovaara |
| **Affects** | architecture.md §4 (web frontend row), developer-experience.md, ADR-0005 (same-origin `/api`), ADR-0008 (what is deployed), operations.md §3 page-speed targets |

## Context

Judokisa has two kinds of screens:

- **Public pages:** the calendar, competition pages, results, competitor pages and info pages. Most visitors arrive on these from a search, a link in WhatsApp or Facebook, or a club newsletter, and many are on a phone at a venue.
- **Signed-in screens:** registration, My people, staff tools and administration. These are interactive forms used by a few hundred people at a time.

Every page uses the same public API (ADR-0005, §4.19). The developer experience must let everything run and be debugged on a laptop (developer-experience.md). The team consists of volunteers and AI agents, so one language and few concepts matter more than raw capability.

## Decision drivers

1. **Public pages work without JavaScript running first.** Search engines index competition and result pages; competitor pages carry `noindex` (Q52). Link previews show the competition's name and date; the services that build them read only the HTML. The first view is fast on 4G (operations.md §3).
2. **Signed-in screens are pleasant to build:** forms, validation, optimistic updates, Finnish and English, WCAG 2.2 AA.
3. **Runs as an ordinary Node.js HTTP server,** locally and on Lambda (through AWS Lambda Web Adapter), with no hosting-specific build layer.
4. **One language** across the frontend, API, infrastructure code (ADR-0008) and tools.
5. **Easy for volunteers:** familiar, well documented, permissively licensed.

## Language

| Option | Notes |
|---|---|
| **TypeScript on Node.js** | One language for the browser, server rendering, API, infrastructure code and tools. Types generated from `api/openapi.yaml` (ADR-0005). The most common skill among web volunteers |
| Python, Go or Kotlin for the API | Each is good for an API, but it adds a second language: the frontend is TypeScript anyway, and types would have to be shared through generated code in two languages |

**Recommendation: TypeScript everywhere,** on the current Node.js LTS release that Lambda supports (version checked in slice 0). The API uses a light HTTP framework that runs as a plain Node server, Hono or Fastify (both MIT), chosen in the slice-0 skeleton.

## Rendering

| Option | Pros | Cons |
|---|---|---|
| A. Browser-only app (static files on S3) | Simplest infrastructure and local setup; any framework works | No link preview per page; indexing slower and less reliable; slower first view on a phone (download the code, then call the API) |
| B. Pages built in advance | Fast and cheap to serve | The data changes all the time (registration counts, new competitions, live results). It needs rebuild triggers, and counts go stale |
| **C. Server rendering for public pages, browser rendering for signed-in screens** | Proper indexing and link previews; fast first view; public HTML is cached by CloudFront | One more Lambda and its adapter; cold starts (mostly hidden by the cache) |

**Decision (agreed 19.12.2026): C.**

- **Public HTML is identical for every visitor.** Anything personal ("you are registered", "followed") is added in the browser after the page loads. This matches BR-API-007 for API responses, and lets CloudFront cache public pages as it caches public API responses. The pages' cache times are in [api/conventions.md §10](../api/conventions.md#10-caching).
- **Signed-in screens** render in the browser. They have no cached HTML and are never indexed (`noindex`).
- **The rendering server reads data only through the public API,** like any other client. It has no direct database access, so the authorization layer is not bypassed (hard rule 1).
- Pages still work as plain links and forms where practical; this is a progressive enhancement, not a no-JavaScript requirement for signed-in screens.

## Frontend framework

The framework must render on the server, take over in the browser, run as a plain Node server and handle both kinds of screens.

| Criterion | React Router v8 (framework mode) | SvelteKit (adapter-node) | Astro | Next.js |
|---|---|---|---|---|
| Licence | MIT | MIT | MIT | MIT |
| Server rendering + browser takeover | Yes | Yes | Yes (islands) | Yes |
| Runs as a plain Node server | Yes (`react-router-serve` or our own server) | Yes (`adapter-node`) | Yes (`@astrojs/node`) | Self-hosting works, but the AWS Lambda path goes through OpenNext, an extra layer we would maintain |
| Signed-in, form-heavy screens | Good (loaders, actions, middleware) | Good (form actions) | Weaker: needs a UI framework inside islands | Good |
| JavaScript sent to a phone | Larger (React runtime) | Small | Smallest for static pages | Larger |
| Volunteer familiarity | High (React) | Medium | Medium | High |
| How reliably AI agents write it | High: by far the most training material | Lower: Svelte 5 changed the syntax, and agents mix old and new | Medium | High |
| Component and accessibility libraries | Many (e.g. React Aria) | Fewer | Uses React or Svelte ones | Many |

- **Next.js** is ruled out: it fails driver 3.
- **Astro** is ruled out as the main framework: it fails driver 2 unless a second UI framework is used inside it.
- **SvelteKit** sends less JavaScript and has simpler code, but React wins on driver 5. More volunteers know React, AI agents (who write much of the code) write it more reliably, and accessible component libraries for WCAG 2.2 AA are mature.

**Decision: React Router v8 in framework mode, with React 19.**

- React Router v8 was released on 17.6.2026. All the v7 opt-in features (middleware, split route modules, the Vite environment API) are on by default, it is ESM-only, and it needs Node.js 22+, React 19 and Vite 7+. Imports come from `react-router` (`react-router-dom` is gone).
- **Pin the current minor version** when the code starts.
- **React's larger runtime is made acceptable by the rendering decision:** public pages arrive as cached HTML, and the speed check (operations.md §6) watches the JavaScript size.

### Check in slice 0 (one day)

Build the F1 calendar (server-rendered, with a filter and `og:` link-preview tags) and the F3 sign-in (email → code → signed in, Finnish and English, against the local token issuer) from the mockups in `design/`. Confirm:

| Measure | How |
|---|---|
| JavaScript on the calendar page (compressed) | Build output, recorded here as the starting budget |
| Lighthouse on throttled 4G, mobile | Lighthouse CI against the operations.md §3 targets |
| Accessibility | axe checks; keyboard and screen-reader walk-through of the sign-in form |
| Finnish and English texts | The i18n library handles messages, plurals and dates; library chosen here |
| Local loop | Hot reload, breakpoints in server and browser code |
| Running behind CloudFront | Through Lambda Web Adapter in a preview stack: cold start, cache headers, `/api` on the same origin (ADR-0005 to verify) |

If the check shows a blocker, this ADR is superseded by a new one, as ADR-0001 requires.

## Consequences

- Two Lambda functions behind CloudFront:
  - **web:** server rendering for public pages; static assets come from S3;
  - **api:** `/api/v1`.
- A public page's cache time is declared in the page's route, and is tested like `x-cache`. The times are in [api/conventions.md §10](../api/conventions.md#10-caching). The calendar and competition pages differ from the API's `public-slow`: they are never served stale.
- The OpenAPI file generates the TypeScript client and types used by both the rendering server and the browser.
- The UI's Finnish and English texts live in one message catalogue per language. The translations check in CI (operations.md §6) reads it.

## Slice-0 results

Recorded as each part of the check is done.

- **i18n library: [use-intl](https://github.com/amannn/next-intl/tree/main/packages/use-intl) (MIT)** (#6). ICU message syntax for plurals and selects, dates and numbers through `Intl` with one fixed time zone (`Europe/Helsinki`), and no global instance, so concurrent server renders can't mix languages. Messages are plain JSON, one file per language (`apps/web/src/i18n/messages/`), typed so a wrong key fails the type check, and read by the translations check (`pnpm translations`). Considered: i18next with react-i18next (larger, a global instance by default, its own plural syntax) and Lingui (needs a compile step and macros).
- **API framework: [Hono](https://hono.dev/) (MIT)** with `@hono/node-server` (MIT) (#5). It has no dependencies of its own, works on the web-standard `Request`/`Response`, so routes are tested in-process with `app.request()`, and runs as a plain Node server for Lambda Web Adapter. Fastify was considered: also a good fit, but larger (its own plugin, schema and logging systems), and its built-in logger would have to be switched off in favour of `@judokisa/log`. Validation and the route table stay our own (`apps/api/src/route.ts`), so the choice is easy to undo.
- **Calendar page check (#9): no blocker.** On the production build the calendar sends 140 KiB gzip / 123 KiB Brotli of JavaScript, recorded as the starting budget. Lighthouse on simulated slow 4G, mobile: LCP 0.75 s, Total Blocking Time 0 ms; axe finds no violations; hot reload and breakpoints work in server and browser code. Details and the bugs it found: [research/react-router-check.md](../research/react-router-check.md).
- **Language in the address,** not a cookie: Finnish at `/`, English under `/en`, `/fi/...` redirects to `/...`. One URL always gives the same HTML, so CloudFront can cache it and search engines index both languages. `<html lang>` follows the address. The account preference doesn't switch a public page (Q90).

- **The API on Lambda: Hono's own adapter** (`@hono/aws-lambda`, MIT), not Lambda Web Adapter (#971, 30.12.2026). It is a small library inside our package. Lambda Web Adapter is a layer owned by another AWS account, and our deploy role has no right to use it. The API has two start files that share the app: `main.ts`, a plain Node server, and `lambda.ts`.
- **Lambda Web Functions** (AWS, October 2026) run a plain Node server without any adapter. Not used: the Pulumi provider (7.58) can't create them, and AWS's announcement doesn't list Stockholm.
- **The website on Lambda: the same adapter from Hono** (#992, 31.12.2026), around React Router's own request handler. Lambda Web Functions were looked at again: the newest Pulumi provider is still 7.58. The package is one file of 3 MB, built from the same build that `react-router-serve` runs. The static files stay out of it, and so does the viewer of `/api-docs`, which only a browser loads and which made the package 17 MB.
  - **CloudFront must send the visitor's host name in `x-forwarded-host`,** in place of what the visitor sent. React Router refuses a posted form whose `Origin` isn't the request's own address, and the search without JavaScript is such a form (BR-REC-011).
  - **A page is sent in one piece,** not streamed. Measured on staging (below), a whole page arrives in under 0.4 seconds, so streaming has little to win. Look again if a page has to wait for something slow.
  - **CloudFront reaches it through API Gateway,** not a function URL (#994, 31.12.2026). To keep a function URL private, CloudFront signs each request, and then a browser must send a hash of a posted form, which it can't do without JavaScript.
  - **Errors are logged by kind and place only,** in `entry.server.tsx`. React Router's default writes whole errors.

- **The website on staging, measured through CloudFront** (#994, 31.12.2026, from Finland, a few requests each, so these show the size and not an average):
  - **Pages, when the functions are awake:** first byte in 0.09 to 0.35 seconds, and the whole page at most 0.05 seconds later. A page is 7 to 9 KB compressed.
  - **Cold start:** of four pages opened at once, two took 1.2 seconds and two 0.3. The slow ones most likely waited for new copies of the website and the API to start. The start times in the functions' own logs were read on 1.1.2027 (below).
  - **The shared cache doesn't hide a cold start yet,** because the pages send no `Cache-Control` (#909). Only static files (a year) and the API's public answers (60 seconds for the competition list) come from it, in 0.03 to 0.16 seconds.
  - **Cache headers work as planned:** the same list is a `Hit from cloudfront` for a visitor, and goes to the API with an app key, `Authorization` or a cookie. Each deploy tries this.

### Cold starts on staging (#1068, 1.1.2027)

From the Lambda report lines of the last days (`initDurationMs` and `durationMs`), and timed `curl` calls from Finland after quiet times. The queries and full results are on [#1068](https://github.com/Judoliitto/judokisa-platform/issues/1068). Both functions have 1024 MB on arm64.

| | Website | API |
|---|---|---|
| Start, median (longest) | 0.33 s (0.44) | 0.85 s (1.08) |
| A copy's first request, run time, median | 0.51 s | 0.27 s |
| A later request, run time, median | 0.08 s | 0.009 s |
| Share of invocations that started a copy | about 4 % | about 4 % |

- **A cold calendar page took 2.57 s to the first byte,** warm 0.25 s (`/?menneet=1`, once, after 31 quiet minutes). It asks the API twice at once, and both calls started a new copy:

  | Part | Seconds |
  |---|---|
  | The browser's connection | 0.04 |
  | The website's function starts | 0.33 |
  | It waits for the slower API call (start 0.88, run 0.38) | 1.26 |
  | The rest of the website's run | 0.61 |
  | Outside both functions (CloudFront, API Gateway, network) | 0.33 (warm: 0.14) |

- **A new database connection in a running copy** added about 30 to 40 ms (two samples). The first connection of a new copy is part of its first run and wasn't measured alone.
- **How long a copy lives** varies. One call after a pause of a minute started a new copy, the website started one after 7 quiet minutes, and both did after about 15. AWS promises no time.
- **The rest of the website's run** is mostly its own first request: when a new copy didn't also wait for the API to start, its first page took 0.52 to 0.62 s, and a later page 0.08 to 0.09 s. Which part of that is loading code, rendering or the connection to the API isn't known.
- **Limits:** one cold page, a handful of cold copies, and staging's traffic is mostly deploys and tests, so the share of cold starts says nothing about visitors. Staging's API also reads the mock sign-in key while it starts, which production won't do. The public pages are cached for at most about a minute (conventions §10), so the cache doesn't hide a cold start after a quiet time.

**Recommendation, not yet decided.** Costs are per environment and month, at the [prices on #1068](https://github.com/Judoliitto/judokisa-platform/issues/1068); savings are **estimates** for a cold calendar page, not measurements, and don't add up.

| Step | Saves (estimate) | Cost |
|---|---|---|
| 1. Give the API its OpenAPI description ready as JSON instead of parsing YAML at every start | 0.15 to 0.35 s | $0 |
| 2. Try 1769 MB (one vCPU instead of about 0.6) | 0.3 to 0.8 s | $0 within the free tier at today's traffic |
| 3. If a cold page's first byte still takes over 1.75 s: open the calendar with its past list (`/?menneet=1`) every 5 minutes, which keeps one website and two API copies awake | up to about 2 s, less when AWS has replaced a copy or more visitors come at once | under $0.10. A new AWS service, so Markus approves it |
| Not now: provisioned concurrency, one website and one API copy | about 1.2 s on the plain calendar (one API call), about 0.3 s where a page makes two at once | $18.61 |
| Not now: provisioned concurrency, one website and two API copies | about 1.2 s with one or two calls | $27.92 |
| Not worth it alone: minified packages | 0 to 0.1 s | $0 |

The 1.75 s is the page-speed target of 2.5 s less about 0.75 s for showing the page. Provisioned copies start ahead, but each still runs its first request slowly, and they cost the most at the quiet times they are for. Keeping the database connection longer would save too little to matter.

- **Why step 1:** the API's package is smaller than the website's, but it starts 0.5 s slower. It parses 0.31 MB of YAML while it starts (`apps/api/src/api-description.ts`). On a developer's Mac, loading the API's package took about 0.12 s, of which the parse was about 0.05 s and the same content as JSON under 0.001 s. The function's processor is much slower.
- **Why so little from minifying:** it halved both packages, but on the same Mac loading took only a few milliseconds less.
- **To find out cheaply what is left:** time a cold page again after each step; log each API call's duration in the website and in `api.response` (numbers only); and read API Gateway's `Latency` and `IntegrationLatency` metrics for the time outside the functions.

**Steps 1 and 2 were then tried** (#1082 and #1083, 1.1.2027). The same page, `/?menneet=1`, timed to the first byte from Finland after a quiet time, each request with a query value of its own so that CloudFront passed it on:

| Staging had | Cold page | Warm page |
|---|---|---|
| 1024 MB, the API parsing YAML (the measurement above) | 2.57 s | 0.25 s |
| 1024 MB, the description as JSON (#1082) | 2.04 s | 0.26 to 0.28 s |
| 1769 MB and JSON (#1083) | 1.91 s | 0.15 to 0.25 s |

- **#1082 helped:** the logs show the API's median start going from 851 to 449 ms (23 cold starts). The website's stayed at 334 ms. Other changes were deployed between the first two page timings, so not all of that difference need be from #1082.
- **The logs at 1769 MB** (read 2.1.2027; medians, with the 1024 MB figures before them):

  | Function | Cold starts | Start | First run | Warm run |
  |---|---|---|---|---|
  | API | 93 and 33 | 889 and 442 ms | 275 and 278 ms | 8.5 and 8.7 ms |
  | Website | 32 and 11 | 332 and 326 ms | 537 and 323 ms | 78 and 48 ms |

- **The API gained nothing.** Its 889 ms at 1024 MB seems to include starts from before #1082: after #1082 the median was already 449 ms at 1024 MB. Its first and warm runs didn't change.
- **The website's runs got about 40 % shorter,** with the same start. Memory may explain only a part: caching (#1067), smaller texts (#1064), split JavaScript (#1065) and the fonts (#1116) changed between the two groups too, and there are only 11 cold starts at 1769 MB.
- **Decided 2.1.2027:** the API goes back to 1024 MB, and the website stays at 1769 MB (#1083).
- The cold page is still over 1.75 s, so step 3 remains open.

## To verify in slice 0

- Node.js LTS version supported by Lambda in eu-north-1; Lambda Web Adapter layer availability and licence (Apache-2.0) in eu-north-1.
- Cold start of the website's function from its own log: done (#1068, above).

## Sources (to re-check in slice 0 unless dated)

- [AWS Lambda Web Adapter](https://github.com/awslabs/aws-lambda-web-adapter)
- [React Router v8 release (Remix blog)](https://remix.run/blog/react-router-v8), [InfoQ on React Router v8](https://www.infoq.com/news/2026/08/react-route-v8/) (checked 19.12.2026)
- [React Router documentation](https://reactrouter.com/)
- [SvelteKit adapter-node](https://svelte.dev/docs/kit/adapter-node)
- [Astro Node adapter](https://docs.astro.build/en/guides/integrations-guide/node/)
- [OpenNext for AWS](https://opennext.js.org/aws)
