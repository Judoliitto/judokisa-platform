// Captures the results mockup (slice 7) as reference screenshots.
//
// Opens specs/design/results-mockup.html once per screen and width (?s=<screen>) and saves
// specs/design/reference/results-<screen>-390.png and -1440.png, full length. The open match
// dialog is captured at window height. results-compare.png shows variants A and B side by side.
// Stops if the mockup's own check finds that its made-up results don't fit together.
// Re-run: node tools/prototype-screenshots/capture-results-mockup.mjs,
// or with screen names to capture only those.
/* global document, window */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const mockup = pathToFileURL(join(root, "specs/design/results-mockup.html")).href;
const outDir = join(root, "specs/design/reference");

const PHONE = { width: 390, height: 844 };
const WEB = { width: 1440, height: 900 };
const SCREENS = [
  "overview",
  "search",
  "search-club",
  "clubs",
  "bracket8",
  "bracket8-byes",
  "bracket16",
  "bracket32",
  "bracket32-full",
  "pool",
  "pool5",
  "two-pools",
  "best-of-three",
  "match",
  "match-rows",
  "a-overview",
  "a-bracket16",
  "a-bracket32",
  "a-pool",
  "live-overview",
  "live-category",
  "live-pool",
  "state-not-uploaded",
  "state-no-results",
  "state-draw-unknown",
  "state-no-hits",
];
/** Other views of a screen, on the phone only. */
const PHONE_VIEWS = {
  "bracket32-first-round": "bracket32&r=0",
  "bracket16-chart": "bracket16&view=chart",
};

const wanted = process.argv.slice(2);
const isWanted = (name) => wanted.length === 0 || wanted.includes(name);
const shots = [
  ...SCREENS.flatMap((name) => [PHONE, WEB].map((size) => ({ name, query: name, size }))),
  ...Object.entries(PHONE_VIEWS).map(([name, query]) => ({ name, query, size: PHONE })),
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { name, query, size } of shots) {
    if (!isWanted(name)) continue;
    await page.setViewportSize(size);
    await page.goto(`${mockup}?s=${query}`);
    await page.evaluate(() => document.fonts.ready);
    const errors = await page.evaluate(() => window.mockErrors);
    if (errors.length > 0) throw new Error(`Inconsistent mock data: ${errors.join("; ")}`);
    const isDialog = name === "match";
    if (!isDialog) {
      // As high as the page, so that the fixed bottom bar is at its end and covers nothing.
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: size.width, height });
    }
    const file = `results-${name}-${size.width}.png`;
    await page.screenshot({ path: join(outDir, file) });
    console.log(file);
  }
  if (isWanted("compare")) {
    await page.setViewportSize(WEB);
    await page.goto(`${mockup}?g=compare`);
    // Each frame reports its height once its fonts are ready.
    await page
      .waitForFunction(
        () =>
          [...document.querySelectorAll("iframe")].every((frame) => frame.style.height !== "844px"),
        undefined,
        { timeout: 5000 },
      )
      .catch(() => undefined);
    await page.screenshot({ path: join(outDir, "results-compare.png"), fullPage: true });
    console.log("results-compare.png");
  }
} finally {
  await browser.close();
}
