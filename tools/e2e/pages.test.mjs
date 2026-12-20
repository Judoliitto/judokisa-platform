// AC-UI-004 and AC-UI-006 (design-system.md §8) for every public page of routes.mjs, against
// the running local stack: run `pnpm dev`, then `pnpm test:e2e`. CI's local-stack job does this.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import {
  foreignHints,
  layoutProblems,
  scrollThrough,
  setTextSize,
  watchRequests,
} from "./checks.mjs";
import { knownProblems, publicRoutes } from "./routes.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const startTimeout = 180_000;

/**
 * The widths of AC-UI-006: the phone layout (ux-brief.md §3), and the narrowest width of
 * BR-UI-008 with text at 200 %.
 */
const sizes = [
  { width: 390, height: 844, text: 100 },
  { width: 320, height: 640, text: 200 },
];

let browser;

/** Loads a route, runs its steps and waits until its texts show. */
async function open(page, route) {
  const response = await page.goto(origin + route.path, { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200, `${route.path} answered`);
  await route.open?.(page);
  for (const text of route.shows) await page.getByText(text).first().waitFor();
}

/** A fresh browser context, closed after `run`. */
async function withContext(options, run) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(30_000);
  try {
    return await run(context);
  } finally {
    await context.close();
  }
}

before(async () => {
  const deadline = Date.now() + startTimeout;
  for (;;) {
    const status = await fetch(origin, { signal: AbortSignal.timeout(30_000) }).then(
      (response) => response.status,
      () => 0,
    );
    if (status === 200) break;
    if (Date.now() > deadline) {
      assert.fail(`${origin} does not answer. Start the local stack with "pnpm dev".`);
    }
    await sleep(1000);
  }
  browser = await chromium.launch();
  // The development server bundles dependencies on first use and may then reload the page,
  // so every page is visited once before anything is checked.
  await withContext({}, async (context) => {
    const page = await context.newPage();
    for (const route of publicRoutes) {
      await page.goto(origin + route.path, { waitUntil: "networkidle" });
    }
  });
});

after(async () => {
  await browser?.close();
});

describe("AC-UI-004: no third-party requests", () => {
  for (const route of publicRoutes) {
    it(route.path, async () => {
      await withContext({ serviceWorkers: "block" }, async (context) => {
        const foreign = await watchRequests(context, origin);
        const page = await context.newPage();
        await open(page, route);
        await scrollThrough(page);
        assert.deepEqual(foreign, [], "requests to other origins");
        assert.deepEqual(await foreignHints(page), [], "connection hints to other origins");
      });
    });
  }
});

describe("AC-UI-006: Finnish labels fit", () => {
  for (const route of publicRoutes.filter((r) => r.locale === "fi")) {
    for (const { width, height, text } of sizes) {
      it(`${route.path} at ${String(width)} px, text at ${String(text)} %`, async () => {
        await withContext({ viewport: { width, height } }, async (context) => {
          const page = await context.newPage();
          await setTextSize(page, text);
          await open(page, route);
          const known = new Set(knownProblems.filter((k) => k.text === text).map((k) => k.problem));
          const problems = await layoutProblems(page);
          assert.deepEqual(
            problems.filter((problem) => !known.has(problem)),
            [],
          );
        });
      });
    }
  }
});
