// Captures the navigation prototype (Q109) as reference screenshots.
//
// Opens specs/design/navigation-prototype.html once per screen and width (#<screen>
// selects the screen; the page lays itself out for the window like the app: phone
// below 1024 px, web from 1024 px) and saves specs/design/reference/<screen>-390.png
// and -1440.png. Screens marked "no reference screenshot" in the index are skipped,
// and so is a 1440 px shot of a phone-only state. Screens with an open sheet or menu
// are captured at window height, the others full length.
// Re-run: pnpm screenshots:navigation, or with screen names to capture only those.
/* global document */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const prototype = pathToFileURL(join(root, "specs/design/navigation-prototype.html")).href;
const outDir = join(root, "specs/design/reference");

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
// Phone-only states: the web has no Valikko, and signed out it has no account menu.
const PHONE_ONLY = new Set(["NAV-valikko-out"]);

const browser = await chromium.launch();
try {
  mkdirSync(outDir, { recursive: true });
  const page = await browser.newPage({ viewport: WIDTHS[0] });
  await page.goto(prototype);
  const all = await page.$$eval("table tr:not([data-no-ref]) a[href^='#NAV-']", (links) =>
    links.map((a) => a.getAttribute("href").slice(1)),
  );
  const wanted = process.argv.slice(2);
  const screens = wanted.length ? all.filter((s) => wanted.includes(s)) : all;
  for (const screen of screens) {
    for (const size of WIDTHS) {
      if (size.width >= 1024 && PHONE_ONLY.has(screen)) continue;
      await page.setViewportSize(size);
      await page.goto("about:blank");
      await page.goto(`${prototype}#${screen}`);
      await page.evaluate(() => document.fonts.ready);
      const overlay = (await page.locator("[role=dialog], [role=menu]").count()) > 0;
      const file = join(outDir, `${screen}-${size.width}.png`);
      if (!overlay) {
        // Grow the window to the page's length, so the fixed bottom bar is drawn at the
        // bottom of the picture rather than where the first screen ended.
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ width: size.width, height: Math.max(height, size.height) });
      }
      await page.screenshot({ path: file });
      console.log(`${screen}-${size.width}.png`);
    }
  }
} finally {
  await browser.close();
}
