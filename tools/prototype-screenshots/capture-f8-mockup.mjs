// Captures the F8 manager screen mockups (issue #164) as reference screenshots.
//
// Opens specs/design/F8-competition-setup-mockup.html once per screen and width
// (#<screen> selects the screen; the page lays itself out for the window like the
// app: phone below 1024 px, web from 1024 px) and saves
// specs/design/reference/<screen>-390.png and -1440.png. Screens with a dialog are
// captured at window height, the others full length.
// Re-run: pnpm screenshots:f8-mockup, or with screen names to capture only those.
/* global document */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const mockup = pathToFileURL(join(root, "specs/design/F8-competition-setup-mockup.html")).href;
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
  const all = await page.$$eval("table a[href^='#F8-']", (links) =>
    links.map((a) => a.getAttribute("href").slice(1)),
  );
  const wanted = process.argv.slice(2);
  const screens = wanted.length ? all.filter((s) => wanted.includes(s)) : all;
  for (const screen of screens) {
    for (const size of WIDTHS) {
      await page.setViewportSize(size);
      await page.goto(`${mockup}#${screen}`);
      await page.evaluate(() => document.fonts.ready);
      const hasDialog = (await page.locator("[role=dialog]").count()) > 0;
      const file = join(outDir, `${screen}-${size.width}.png`);
      await page.screenshot({ path: file, fullPage: !hasDialog });
      console.log(`${screen}-${size.width}.png`);
    }
  }
} finally {
  await browser.close();
}
