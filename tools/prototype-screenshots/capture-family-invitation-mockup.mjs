// Captures the own-login invitation mockup (issue #435) as reference screenshots.
//
// Opens specs/design/family-invitation-mockup.html once per state and width
// (#<state> selects the state) and saves
// specs/design/reference/<state>-390.png and -1440.png. States with a dialog are
// captured at window height, the others full length. The mockup's own bar is left out.
// Re-run: node tools/prototype-screenshots/capture-family-invitation-mockup.mjs,
// or with state names to capture only those.
/* global document */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const mockup = pathToFileURL(join(root, "specs/design/family-invitation-mockup.html")).href;
const outDir = join(root, "specs/design/reference");

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

const browser = await chromium.launch();
try {
  mkdirSync(outDir, { recursive: true });
  const page = await browser.newPage({ viewport: WIDTHS[0] });
  await page.goto(mockup);
  const all = await page.$$eval("#mock a", (links) =>
    links.map((a) => a.getAttribute("href").slice(1)),
  );
  const wanted = process.argv.slice(2);
  for (const state of wanted.length ? all.filter((s) => wanted.includes(s)) : all) {
    for (const size of WIDTHS) {
      await page.setViewportSize(size);
      await page.goto(`${mockup}#${state}`);
      await page.addStyleTag({ content: "#mock{display:none}" });
      await page.evaluate(() => document.fonts.ready);
      const hasDialog = (await page.locator("[role=dialog]").count()) > 0;
      const file = join(outDir, `${state}-${size.width}.png`);
      await page.screenshot({ path: file, fullPage: !hasDialog });
      console.log(`${state}-${size.width}.png`);
    }
  }
} finally {
  await browser.close();
}
