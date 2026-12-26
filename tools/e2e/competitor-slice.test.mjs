// The competitor pages from end to end in a real browser (features/competitor-record.md
// AC-REC-007, AC-REC-009 and AC-REC-012), against the running local stack started with the sample
// data's "today" (README.md). Iida Lehtinen chooses an avatar, and Sanna, her guardian, hides her
// public page; both are put back, and so is her grade.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { layoutProblems, setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const IIDA = "0193a5c0-0000-7000-8000-000000004002";
const PAGE = `/kilpailijat/${IIDA}`;
/** The public list of Lahden Marraskuun Judo 2026, where Iida is the only competitor. */
const LIST = "/kilpailut/lahden-marraskuun-judo-2026/kilpailijat";
/** The list names the last name first. */
const LISTED = "Lehtinen Iida";
const PHONE = { width: 390, height: 844 };
const WEB = { width: 1440, height: 900 };

const messages = JSON.parse(
  await readFile(new URL("../../apps/web/src/i18n/messages/fi.json", import.meta.url), "utf8"),
);
const { profile: fi, privateRecord } = messages;

let browser;
let db;
let earlier;

before(async () => {
  const deadline = Date.now() + 180_000;
  for (;;) {
    const status = await fetch(origin, { signal: AbortSignal.timeout(30_000) }).then(
      (response) => response.status,
      () => 0,
    );
    if (status === 200) break;
    if (Date.now() > deadline) assert.fail(`${origin} does not answer. Start "pnpm dev".`);
    await sleep(1000);
  }
  browser = await chromium.launch();
  db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
  ({ rows: earlier } = await db.query(
    `SELECT id, judo_grade, profile_picture_key, public_page_visible, updated_at
       FROM persons WHERE id = $1`,
    [IIDA],
  ));
  // The sample data's state: a visible page and initials.
  await db.query(
    `UPDATE persons SET judo_grade = 'kyu3', profile_picture_key = NULL, public_page_visible = NULL
      WHERE id = $1`,
    [IIDA],
  );
  // The development server bundles dependencies on first use and may then reload the page.
  const page = await browser.newPage();
  for (const path of ["/kirjaudu", "/haku", LIST]) {
    await page.goto(origin + path, { waitUntil: "networkidle" });
  }
  await page.close();
});

after(async () => {
  await browser?.close();
  if (!db) return;
  for (const person of earlier ?? [])
    await db.query(
      `UPDATE persons SET judo_grade = $2, profile_picture_key = $3, public_page_visible = $4,
              updated_at = $5
        WHERE id = $1`,
      Object.values(person),
    );
  await db.end();
});

/** A fresh browser: a visitor, or signed in as `persona`. */
async function as(persona, run, { viewport = PHONE, text } = {}) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text) await setTextSize(page, text);
    if (persona) {
      await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: persona }).click();
      await page.waitForURL(origin + "/omat");
    }
    const open = (path) => page.goto(origin + path, { waitUntil: "networkidle" });
    return await run(page, page.getByRole("main"), open);
  } finally {
    await context.close();
  }
}

/** Saves the profile after `change`. */
async function saveProfile(page, main, change) {
  await change();
  await main.getByRole("button", { name: fi.save }).click();
  await main.getByText(fi.saved).waitFor();
}

const listLink = (main) => main.getByRole("link", { name: LISTED, exact: true });
const searchLink = (main) => main.getByRole("link", { name: "Iida Lehtinen", exact: true });

async function search(page, main) {
  await page.getByRole("searchbox", { name: "Hae kilpailuja ja kilpailijoita" }).fill("iida leh");
  await page.keyboard.press("Enter");
  await main.getByRole("heading", { level: 2, name: "Kilpailijat", exact: true }).waitFor();
}

/** What a visitor gets: the page, the search result and the link in the competitor list. */
async function assertPublic(isVisible) {
  await as(null, async (page, main, open) => {
    await open(LIST);
    await main.getByText(LISTED).filter({ visible: true }).waitFor();
    assert.equal(await listLink(main).count(), isVisible ? 1 : 0);
    if (isVisible) {
      assert.equal(await listLink(main).getAttribute("href"), PAGE);
      await listLink(main).click();
      await page.waitForURL(origin + PAGE);
      await main.getByRole("heading", { level: 1, name: "Iida Lehtinen" }).waitFor();
    }

    await open("/haku");
    await search(page, main);
    if (isVisible) {
      await searchLink(main).waitFor();
      assert.equal(await searchLink(main).getAttribute("href"), PAGE);
    } else {
      await main.getByText("Ei kilpailijoita haulla ”iida leh”.").waitFor();
      assert.equal(await searchLink(main).count(), 0);
    }
  });
  for (const persona of [null, "Iida Lehtinen", "Sanna Lehtinen"]) {
    await as(persona, async (_page, main, open) => {
      const response = await open(PAGE);
      assert.equal(response?.status(), isVisible ? 200 : 404, persona ?? "a visitor");
      const heading = isVisible ? "Iida Lehtinen" : "Sivua ei löytynyt";
      await main.getByRole("heading", { level: 1, name: heading }).waitFor();
    });
  }
}

/** Iida's and Sanna's private record, and whether it says that the public page is hidden. */
async function assertPrivate(isHidden) {
  for (const [persona, path, title] of [
    ["Iida Lehtinen", "/omat/historia", privateRecord.hiddenTitle],
    ["Sanna Lehtinen", `/omat/henkilot/${IIDA}/historia`, privateRecord.hiddenTitleOther],
  ]) {
    await as(persona, async (_page, main, open) => {
      await open(path);
      await main.getByRole("heading", { level: 1, name: "Iida Lehtinen" }).waitFor();
      const link = main.getByRole("link", { name: privateRecord.publicPage });
      if (isHidden) await main.getByText(title).waitFor();
      else await link.waitFor();
      assert.equal(await main.getByText(title).count(), isHidden ? 1 : 0);
      assert.equal(await link.count(), isHidden ? 0 : 1);
    });
  }
}

describe("AC-REC-012 — Names in the competitor list link to visible pages", () => {
  for (const [name, viewport, text] of [
    ["the web", WEB],
    ["a phone", PHONE],
    ["a narrow phone with 200 % text", { width: 320, height: 844 }, 200],
  ]) {
    it(`AC-REC-012: the name is a link on ${name}`, async () => {
      await as(
        null,
        async (page, main, open) => {
          await open(LIST);
          await listLink(main).waitFor();
          assert.equal(await listLink(main).getAttribute("href"), PAGE);
          assert.deepEqual(await layoutProblems(page), []);
          await listLink(main).focus();
          await page.keyboard.press("Enter");
          await page.waitForURL(origin + PAGE);
        },
        { viewport, text },
      );
    });
  }
});

describe("AC-REC-009 — Hiding and showing the page", () => {
  const visibility = (main) => main.getByRole("switch", { name: fi.publicPage.label });

  it("AC-REC-009: Sanna hides Iida's page, Iida shows it again", async () => {
    await assertPublic(true);
    await assertPrivate(false);

    await as("Sanna Lehtinen", async (page, main, open) => {
      await open(`/omat/henkilot/${IIDA}`);
      await saveProfile(page, main, async () => {
        await visibility(main).focus();
        await page.keyboard.press("Space");
      });
    });
    await assertPublic(false);
    await assertPrivate(true);

    await as("Iida Lehtinen", async (page, main, open) => {
      await open("/omat/tiedot");
      assert.equal(await visibility(main).isChecked(), false);
      await saveProfile(page, main, async () => {
        await visibility(main).focus();
        await page.keyboard.press("Space");
      });
    });
    await assertPublic(true);
    await assertPrivate(false);
  });
});

describe("AC-REC-007 — Choosing an avatar", () => {
  /** The drawing of a ready-made avatar: only these have a belt. */
  const drawn = (scope) => scope.locator("svg:has([class*=fill-belt-])").first();

  /**
   * The same drawing in each place: the fox in the belt that the profile's choices have.
   * Without a chosen avatar, each shows initials.
   */
  async function assertEverywhere(belt) {
    const seen = [];
    let choice;
    await as("Iida Lehtinen", async (_page, main, open) => {
      await open("/omat/tiedot");
      const radios = main.getByRole("radiogroup", { name: fi.avatarChoice.label });
      await radios.waitFor();
      if (belt) {
        // The label that holds the radio "Kettu" has its picture.
        const fox = radios
          .locator("label")
          .filter({ has: main.page().getByRole("radio", { name: "Kettu", exact: true }) });
        choice = await drawn(fox).innerHTML();
        assert.match(choice, new RegExp(`fill-belt-${belt}`));
      }
      // The picture beside the name, above the choices.
      const own = main.locator("form > div").filter({ hasText: "Iida Lehtinen" }).first();
      seen.push(["profile", await pictureOf(own)]);
      await open("/omat/historia");
      const heading = main.getByRole("heading", { level: 1, name: "Iida Lehtinen" });
      await heading.waitFor();
      seen.push(["private record", await pictureOf(beside(heading))]);
      await open("/omat");
      const greeting = main.getByRole("heading", { level: 1, name: "Hei Iida" });
      await greeting.waitFor();
      const greetingRow = greeting.locator("..");
      if (belt) await drawn(greetingRow).waitFor();
      seen.push(["Omat", await pictureOf(greetingRow)]);
    });
    await as(null, async (page, main, open) => {
      await open(PAGE);
      const heading = main.getByRole("heading", { level: 1, name: "Iida Lehtinen" });
      await heading.waitFor();
      seen.push(["public page", await pictureOf(beside(heading))]);
      await open("/haku");
      await search(page, main);
      await searchLink(main).waitFor();
      const row = main.getByRole("listitem").filter({ has: searchLink(page) });
      seen.push(["search", await pictureOf(row)]);
    });
    for (const [place, picture] of seen) {
      assert.equal(picture, belt ? choice : "IL", `${place} with ${belt ?? "no avatar"}`);
    }
  }

  /** The block that holds the avatar and, in a column of its own, the name. */
  const beside = (heading) => heading.locator("xpath=../..");
  /** The avatar's drawing, or its initials. */
  async function pictureOf(scope) {
    const avatar = scope.locator("span.rounded-full").first();
    await avatar.waitFor();
    return (await drawn(avatar).count())
      ? await drawn(avatar).innerHTML()
      : await avatar.textContent();
  }

  const choose = (name) =>
    as("Iida Lehtinen", async (page, main, open) => {
      await open("/omat/tiedot");
      await saveProfile(page, main, () => main.getByText(name, { exact: true }).first().click());
    });
  const grade = (value) =>
    db.query("UPDATE persons SET judo_grade = $2 WHERE id = $1", [IIDA, value]);

  it("AC-REC-007: the fox shows wherever the avatar appears and its belt follows the grade", async () => {
    await assertEverywhere(null);
    await choose("Kettu");
    await assertEverywhere("green");
    await grade("kyu2");
    await assertEverywhere("blue");
    await grade(null);
    await assertEverywhere("white");
    await choose("Nimikirjaimet");
    await assertEverywhere(null);
  });
});
