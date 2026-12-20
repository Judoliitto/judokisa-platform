// Captures reference screenshots of prototype screens (design-system.md §6 step 2).
//
// Opens specs/design/Judokisa F1-F10 standalone.html, which shows the phone
// (390 px) and web (1440 px) versions of the prototype side by side, drives
// both to each F1 screen in Finnish, and saves one full-length screenshot per
// screen and width to specs/design/reference/. Re-run: pnpm screenshots:prototype
/* global document, getComputedStyle */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const prototype = join(root, "specs/design/Judokisa F1-F10 standalone.html");
const outDir = join(root, "specs/design/reference");

/** The prototype's two frames: element id on the canvas and the width it renders. */
const FRAMES = [
  { id: "3a", width: 390 },
  { id: "3b", width: 1440 },
];

/** Opens a competition from the front page list. */
const openCompetition = (name) => async (frame) => {
  await frame.getByRole("button", { name }).first().click();
};
const showPast = async (frame) => {
  await frame.getByRole("button", { name: "Näytä menneet kilpailut" }).click();
};
/** On the phone the Info page menu is a drop-down ("Sivu …"); on the web it is always shown. */
const openInfoMenu = async (frame) => {
  const toggle = frame.getByRole("button", { name: /^Sivu / });
  if (await toggle.count()) await toggle.click();
};
const openInfo = (page) => async (frame) => {
  await openCompetition(/Tampereen Talvijudo 2026/)(frame);
  await frame.getByRole("tab", { name: "Info" }).click();
  if (page) {
    await openInfoMenu(frame);
    await frame.getByRole("button", { name: page, exact: true }).click();
  }
};

/**
 * F1 screens (ux-brief.md F1) and the steps that reach each from the front page.
 * `widths` limits a screen to the frames where it differs.
 */
const SCREENS = [
  {
    name: "F3-sign-in",
    steps: [
      async (frame) => {
        if (await frame.getByRole("button", { name: "Oma tili" }).count()) {
          await frame.getByRole("button", { name: "Oma tili" }).click();
          await frame.getByText("Kirjaudu ulos").click();
        }
        await frame.getByRole("button", { name: "Kirjaudu", exact: true }).click();
      },
    ],
  },
  { name: "F1-calendar", steps: [] },
  { name: "F1-calendar-past", steps: [showPast] },
  { name: "F1-overview-open", steps: [openCompetition(/Tampereen Talvijudo 2026/)] },
  { name: "F1-overview-full", steps: [openCompetition(/Pohjoisen Judokisat 2027/)] },
  { name: "F1-overview-not-open", steps: [openCompetition(/Judon SM-kilpailut 2027/)] },
  { name: "F1-overview-cancelled", steps: [openCompetition(/Rovaniemen Joulujudo 2026/)] },
  { name: "F1-overview-completed", steps: [showPast, openCompetition(/Savon Judo/)] },
  { name: "F1-info-general", steps: [openInfo()] },
  { name: "F1-info-menu", widths: [390], steps: [openInfo(), openInfoMenu] },
  { name: "F1-info-schedule", steps: [openInfo("Aikataulu")] },
  { name: "F1-info-weigh-in", steps: [openInfo("Punnitus")] },
  { name: "F1-info-entry-fee", steps: [openInfo("Osallistumismaksu")] },
  { name: "F1-info-travel", steps: [openInfo("Matkat ja majoitus")] },
  { name: "F1-info-contacts", steps: [openInfo("Yhteystiedot")] },
];

/** Loads the prototype fresh, so every screen starts from the same state. */
async function load(page) {
  await page.goto(pathToFileURL(prototype).href);
  await page.waitForFunction(() => !document.getElementById("__bundler_loading"), null, {
    timeout: 60_000,
  });
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Lets the frame's scrolling screen grow to its full content height and returns
 * the app element to screenshot. Marks it with data-capture for the locator.
 */
async function expand(page, frameId) {
  await page.evaluate((id) => {
    const frame = document.getElementById(id);
    const scrollers = [...frame.querySelectorAll("*")].filter(
      (el) => ["auto", "scroll"].includes(getComputedStyle(el).overflowY) && el.clientHeight > 300,
    );
    if (scrollers.length !== 1) throw new Error(`frame ${id}: expected one scroller`);
    const scroller = scrollers[0];
    const app = scroller.parentElement;
    // Short screens keep the device height, so drop-downs near the bottom stay visible.
    scroller.style.minHeight = `${scroller.clientHeight}px`;
    for (let el = scroller; el && el !== frame; el = el.parentElement) {
      el.style.height = "auto";
      el.style.maxHeight = "none";
      el.style.overflow = "visible";
    }
    app.setAttribute("data-capture", "");
  }, frameId);
  return page.locator(`[id="${frameId}"] [data-capture]`);
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 2000, height: 1200 }, locale: "fi-FI" });
  page.setDefaultTimeout(10_000);
  for (const screen of SCREENS) {
    if (process.argv[2] && screen.name !== process.argv[2]) continue;
    await load(page);
    for (const { id, width } of FRAMES) {
      if (screen.widths && !screen.widths.includes(width)) continue;
      const frame = page.locator(`[id="${id}"]`);
      // The prototype starts in Finnish; its language switch then offers English.
      await frame.getByRole("button", { name: "In English" }).waitFor();
      for (const step of screen.steps) {
        await step(frame);
        await page.waitForTimeout(300);
      }
      await page.mouse.move(0, 0); // no hover highlight in the shot
      const app = await expand(page, id);
      await page.waitForTimeout(300);
      const file = join(outDir, `${screen.name}-${width}.png`);
      await app.screenshot({ path: file, animations: "disabled" });
      console.log(`saved ${file.slice(root.length + 1)}`);
    }
  }
  await browser.close();
}

await main();
