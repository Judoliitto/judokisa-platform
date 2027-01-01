// The measurements themselves: pages and taps in a real browser, reads of the API with fetch.
/* global document, window, PerformanceObserver, location, requestAnimationFrame, performance */
/* global fetch, AbortSignal, crypto -- Node.js 24 globals */
import { setTimeout as sleep } from "node:timers/promises";
import { cpuSlowdown, network, phone } from "./plan.mjs";

const TIMEOUT = 60_000;

/** Runs in the page before its own scripts. */
function observe() {
  const seen = { content: 0, jumps: 0, attached: 0 };
  window.__perf = seen;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) seen.content = entry.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (!entry.hadRecentInput) seen.jumps += entry.value;
  }).observe({ type: "layout-shift", buffered: true });
  // React marks each element that it has attached to with a property of its own.
  const attached = (element) => Object.keys(element).some((key) => key.startsWith("__reactProps$"));
  const look = () => {
    const controls =
      document.readyState === "loading"
        ? []
        : [...document.querySelectorAll("body :is(a[href], button, input, select)")];
    if (controls.length > 0 && controls.every(attached)) seen.attached = performance.now();
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** A page of a phone of its own, with nothing cached, on the slow network and processor. */
async function withPhone(browser, { slowNetwork }, run) {
  const context = await browser.newContext(phone);
  context.setDefaultTimeout(TIMEOUT);
  try {
    const page = await context.newPage();
    await page.addInitScript(observe);
    const session = await context.newCDPSession(page);
    if (slowNetwork) {
      await session.send("Network.enable");
      await session.send("Network.emulateNetworkConditions", { offline: false, ...network });
    }
    await session.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown });
    return await run(page);
  } finally {
    await context.close();
  }
}

/** Loads a page and waits until its buttons work and nothing more is asked for. */
async function open(page, url) {
  const response = await page.goto(url);
  if (response?.status() !== 200) throw new Error(`answered ${String(response?.status())}`);
  await page.waitForFunction(() => window.__perf.attached > 0);
  await page.waitForLoadState("networkidle");
  if ((await page.locator("main h1").count()) === 0) throw new Error("has no heading");
}

/** Milliseconds, layout jumps and the compressed bytes of the page's JavaScript. */
export async function measurePage(browser, url, options) {
  return withPhone(browser, options, async (page) => {
    await open(page, url);
    const measured = await page.evaluate(() => {
      const scripts = new Map(
        performance
          .getEntriesByType("resource")
          .filter((entry) => new URL(entry.name).pathname.endsWith(".js"))
          .map((entry) => [entry.name, entry.encodedBodySize]),
      );
      const js = [...scripts.values()].reduce((sum, bytes) => sum + bytes, 0);
      return { ...window.__perf, js };
    });
    // No page is without JavaScript: nothing counted would look like a large saving.
    if (measured.js === 0) throw new Error("has no JavaScript to count");
    return measured;
  });
}

/** Milliseconds from tapping a link until the new page's content is there. */
export async function measureTap(browser, origin, { from, to, shows }, options) {
  return withPhone(browser, options, async (page) => {
    await open(page, origin + from);
    const path = new URL(to, origin).pathname;
    // Both times are the page's own, so the test's own delays don't count.
    await page.evaluate(
      ({ path, shows }) => {
        let start;
        document.addEventListener("click", () => (start = performance.now()), {
          capture: true,
          once: true,
        });
        const look = () => {
          const found =
            start !== undefined &&
            location.pathname === path &&
            [...document.querySelectorAll(shows.selector)].some((element) =>
              element.textContent.includes(shows.text),
            );
          if (found) window.__perf.tap = performance.now() - start;
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      },
      { path, shows },
    );
    await page.locator(`main a[href="${to}"]`).first().tap();
    await page.waitForFunction(() => window.__perf.tap !== undefined);
    return page.evaluate(() => window.__perf.tap);
  });
}

/** The ID in the answer of `path`. */
export async function readId(origin, path) {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error(`answered ${String(response.status)}`);
  return (await response.json()).id;
}

/** Milliseconds until the first byte of an answer that CloudFront doesn't have. */
export async function measureRead(origin, { path, body }) {
  const url = new URL(path, origin);
  // A query string is a part of CloudFront's cache key, and the API ignores one it doesn't know.
  if (!body) url.searchParams.set("perf", crypto.randomUUID());
  // Well under staging's limit of 20 requests a second for everyone together.
  await sleep(200);
  const start = performance.now();
  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT),
    ...(body && {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const time = performance.now() - start;
  await response.arrayBuffer();
  if (!response.ok) throw new Error(`answered ${String(response.status)}`);
  if (/^(Hit|RefreshHit)/.test(response.headers.get("x-cache") ?? ""))
    throw new Error("came from CloudFront's cache");
  return time;
}
