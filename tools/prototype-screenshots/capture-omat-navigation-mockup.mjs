// Captures the Omat navigation mockup (slice 5b, Q144) as reference screenshots.
//
// Opens specs/design/omat-navigation-mockup.html once per screen and width (?s=<screen>)
// and saves specs/design/reference/<name>-390.png and -1440.png. Open menus are captured at
// window height, the others full length.
// Re-run: node tools/prototype-screenshots/capture-omat-navigation-mockup.mjs,
// or with names to capture only those.
/* global document */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const mockup = pathToFileURL(join(root, "specs/design/omat-navigation-mockup.html")).href;
const outDir = join(root, "specs/design/reference");

const PHONE = { width: 390, height: 844 };
const WEB = { width: 1440, height: 900 };
const SCREENS = [
  { name: "OMAT-menu", screen: "omat-leena-menu", sizes: [PHONE, WEB] },
  { name: "OMAT-menu-no-bar", screen: "ilmo-sanna-menu", sizes: [PHONE] },
  { name: "OMAT-back", screen: "henkilot-sanna", sizes: [PHONE, WEB] },
  { name: "OMAT-back-deeper", screen: "tiedot-sanna", sizes: [PHONE, WEB] },
  { name: "OMAT-organizer", screen: "omat-leena", sizes: [PHONE, WEB] },
  { name: "OMAT-parent", screen: "omat-sanna", sizes: [PHONE, WEB] },
  { name: "OMAT-teen", screen: "omat-aino", sizes: [PHONE, WEB] },
];

const wanted = process.argv.slice(2);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { name, screen, sizes } of SCREENS) {
    if (wanted.length && !wanted.includes(name)) continue;
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.goto(`${mockup}?s=${screen}`);
      await page.evaluate(() => document.fonts.ready);
      const file = `${name}-${size.width}.png`;
      await page.screenshot({ path: join(outDir, file), fullPage: !screen.endsWith("-menu") });
      console.log(file);
    }
  }
} finally {
  await browser.close();
}
