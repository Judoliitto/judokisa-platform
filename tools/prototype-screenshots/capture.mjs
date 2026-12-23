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

/** Registration (F4): opens a competition and presses its registration button. */
const openRegistration = (name, button) => async (frame) => {
  await openCompetition(name)(frame);
  await frame.getByRole("button", { name: button, exact: true }).click();
};
const TAMPERE = /Tampereen Talvijudo 2026/;
const POHJOIS = /Pohjoisen Judokisat 2027/;
const REGISTER = "Ilmoittaudu";
const WAITLIST = "Ilmoittaudu jonotuslistalle";
const choosePersons =
  (...names) =>
  async (frame) => {
    for (const name of names) await frame.getByText(name).click();
  };
const next = async (frame) => frame.getByRole("button", { name: "Seuraava" }).click();
const review = async (frame) =>
  frame.getByRole("button", { name: "Tarkista ilmoittautuminen" }).click();
const confirm = async (frame) =>
  frame.getByRole("button", { name: /^Vahvista \d+ ilmoittautumista$/ }).click();
const joinWaitlist = async (frame) =>
  frame.getByRole("button", { name: /^Liity jonotuslistalle/ }).click();
const selectCategory = (label) => async (frame) =>
  frame.locator("select").nth(0).selectOption({ label });
const EETU = "Eetu Lehtinen";
const IIDA = "Iida Lehtinen";
/** Confirms two registrations for Tampereen Talvijudo, then opens My registrations. */
const registeredAndOpenMine = [
  openRegistration(TAMPERE, REGISTER),
  choosePersons(EETU, IIDA),
  next,
  review,
  confirm,
  async (frame) => frame.getByRole("button", { name: "Omat ilmoittautumiset" }).click(),
];

/**
 * Family screens (F4 and F6): the account menu, sign-in as a persona and the add-child flow.
 * Sanna (adult, guardian) is signed in by default; Aino (15, own login) signs in by code.
 */
const menuItem = (name) => async (frame) => {
  await frame.getByRole("button", { name: "Oma tili" }).click();
  await frame.getByRole("button", { name, exact: true }).first().click();
};
const signInAs = (persona) => async (frame) => {
  if (await frame.getByRole("button", { name: "Oma tili" }).count()) {
    await frame.getByRole("button", { name: "Oma tili" }).click();
    await frame.getByText("Kirjaudu ulos").click();
  }
  await frame.getByRole("button", { name: "Kirjaudu", exact: true }).click();
  await frame
    .locator("button")
    .filter({ hasText: new RegExp(`^${persona}`) })
    .first()
    .click();
  await frame.getByRole("button", { name: "Lähetä koodi" }).click();
  await frame.locator("input").first().fill("123456"); // prototype's valid test code
  await frame.getByRole("button", { name: "Kirjaudu", exact: true }).last().click();
  await frame.getByRole("button", { name: "Oma tili" }).waitFor();
};
const openMyPeople = menuItem("Omat henkilöt");
const openAddChild = [
  openMyPeople,
  (frame) => frame.getByRole("button", { name: "Lisää lapsi" }).click(),
];
const openLinkForm = [
  ...openAddChild,
  (frame) => frame.getByText("Linkitä olemassa oleva lapsi").first().click(),
];
/** The existing child record that a link request can find: the Oona Lehtinen row of sample-data.md §1. */
const findChild = [
  (frame) => frame.locator("input").nth(0).fill("Oona Lehtinen"),
  (frame) => frame.locator("input").nth(1).fill("2019"),
  (frame) => frame.getByRole("button", { name: "Hae", exact: true }).click(),
];
const sendLinkRequest = (frame) =>
  frame.getByRole("button", { name: "Lähetä linkityspyyntö" }).click();
/** Typed into the "Add child" form: Elsa Lehtinen, the made-up child of sample-data.md §1 (the Elsa row), not a record. */
const createChild = [
  (frame) => frame.getByRole("button", { name: "Luo uusi lapsi" }).click(),
  (frame) => frame.locator("input").nth(0).fill("Elsa"),
  (frame) => frame.locator("input").nth(1).fill("Lehtinen"),
  (frame) => frame.locator("input").nth(2).fill("9"),
  (frame) => frame.locator("input").nth(3).fill("5"),
  (frame) => frame.locator("input").nth(4).fill("2019"),
  (frame) => frame.getByRole("button", { name: "Tallenna lapsi" }).click(),
];
const whoCanActForAino = [signInAs("Aino"), menuItem("Kuka voi toimia puolestani")];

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
  {
    name: "F1-competitors",
    steps: [
      openCompetition(/Lahden Marraskuun Judo 2026/),
      (frame) => frame.getByRole("tab", { name: "Kilpailijat" }).click(),
    ],
  },
  // Registration (F4). The prototype's "full" state is the whole competition full, not one category.
  { name: "F4-register-choose-persons", steps: [openRegistration(TAMPERE, REGISTER)] },
  {
    name: "F4-register-person-form",
    steps: [openRegistration(TAMPERE, REGISTER), choosePersons(EETU, IIDA), next],
  },
  {
    name: "F4-register-ineligible-category",
    steps: [
      openRegistration(TAMPERE, REGISTER),
      choosePersons(EETU),
      next,
      selectCategory("M21 · U21 miehet"),
    ],
  },
  { name: "F4-register-full-competition", steps: [openRegistration(POHJOIS, WAITLIST)] },
  {
    name: "F4-register-review",
    steps: [openRegistration(TAMPERE, REGISTER), choosePersons(EETU, IIDA), next, review],
  },
  { name: "F4-register-confirmation", steps: [...registeredAndOpenMine.slice(0, 5)] },
  {
    name: "F4-register-waitlisted-confirmation",
    steps: [openRegistration(POHJOIS, WAITLIST), choosePersons(EETU), next, review, joinWaitlist],
  },
  // My registrations (F4): the page lists every registration; its rows show the normal,
  // waitlisted and past-deadline states together.
  { name: "F4-my-registrations", steps: registeredAndOpenMine },
  {
    name: "F4-my-registrations-withdraw",
    steps: [
      ...registeredAndOpenMine,
      async (frame) => frame.getByRole("button", { name: "Peru", exact: true }).first().click(),
    ],
  },
  // Family (F4): My people, add a child and own profile. Sanna is the adult guardian,
  // Aino the 15-year-old with her own login.
  { name: "F4-family-my-people", steps: [openMyPeople] },
  {
    name: "F4-family-my-people-pending",
    steps: [...openLinkForm, ...findChild, sendLinkRequest],
  },
  { name: "F4-family-add-child-choice", steps: [...openAddChild] },
  {
    name: "F4-family-add-child-form",
    steps: [
      ...openAddChild,
      (frame) => frame.getByRole("button", { name: "Luo uusi lapsi" }).click(),
    ],
  },
  { name: "F4-family-add-child-created", steps: [...openAddChild, ...createChild] },
  { name: "F4-family-add-child-link-request", steps: [...openLinkForm, ...findChild] },
  { name: "F4-family-own-profile-adult", steps: [menuItem("Omat tiedot")] },
  {
    name: "F4-family-own-profile-teen",
    steps: [signInAs("Aino"), menuItem("Omat tiedot")],
  },
  // Who can act for me (F6): Aino has a guardian request from Tiina Koskinen, then approves it.
  { name: "F6-who-can-act-request-waiting", steps: [...whoCanActForAino] },
  {
    name: "F6-who-can-act-approved",
    steps: [
      ...whoCanActForAino,
      (frame) => frame.getByRole("button", { name: "Hyväksy", exact: true }).first().click(),
    ],
  },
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
