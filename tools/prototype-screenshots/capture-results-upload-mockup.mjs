// Captures the upload mockup of the results (slice 7, step 7.8) as reference screenshots.
//
// Opens specs/design/results-upload-mockup.html once per screen and width (?s=<screen>) and saves
// specs/design/reference/results-upload-<screen>-390.png and -1440.png, full length. A screen with
// an open dialog is captured at window height.
// Re-run: node tools/prototype-screenshots/capture-results-upload-mockup.mjs,
// or with screen names to capture only those.
/* global document */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const mockup = pathToFileURL(join(root, "specs/design/results-upload-mockup.html")).href;
const outDir = join(root, "specs/design/reference");

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const SCREENS = [
  "choose",
  "checking",
  "summary",
  "summary-warnings",
  "confirm-publish",
  "confirm-replace",
  "published",
  "history",
  "refused",
  "refused-reasons",
  "conflict",
  "may-not-upload",
  "not-open",
  "completed-operator",
  "completed-admin",
  "checklist",
  "public-unfinished",
  "public-unfinished-class",
  "public-withdrawn",
];

const wanted = process.argv.slice(2);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const name of SCREENS.filter((screen) => wanted.length === 0 || wanted.includes(screen))) {
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto(`${mockup}?s=${name}`);
      await page.evaluate(() => document.fonts.ready);
      if (!name.startsWith("confirm-")) {
        // As high as the page, so that the fixed bottom bar is at its end and covers nothing.
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width: size.width, height });
      }
      const file = `results-upload-${name}-${size.width}.png`;
      await page.screenshot({ path: join(outDir, file) });
      console.log(file);
    }
  }
} finally {
  await browser.close();
}
