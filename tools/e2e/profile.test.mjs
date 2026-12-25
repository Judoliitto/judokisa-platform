// The picture and visibility on the profile (features/competitor-record.md §5, AC-REC-007 and
// AC-REC-008) in a real browser, against the running local stack started with the sample data's
// "today" (README.md). Eetu gets a login of his own here; it and the changes are taken back.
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
const id = (number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const EETU = id(4001);
const IIDA = id(4002);
const EETUS_ACCOUNT = id(990614);
const EETUS_EMAIL = "eetu.lehtinen@example.com";
const PICTURES = [
  "Nimikirjaimet",
  "Judopuku",
  "Judoka, lyhyet hiukset",
  "Judoka, poninhäntä",
  "Kettu",
  "Karhu",
];

const fi = JSON.parse(
  await readFile(new URL("../../apps/web/src/i18n/messages/fi.json", import.meta.url), "utf8"),
).profile;

let browser;
let db;
let earlier;

const removeLogin = async () => {
  await db.query("DELETE FROM sessions WHERE account_id = $1", [EETUS_ACCOUNT]);
  await db.query("DELETE FROM accounts WHERE id = $1", [EETUS_ACCOUNT]);
  await db.query("DELETE FROM local_identities WHERE id = $1", [EETUS_ACCOUNT]);
};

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
       FROM persons WHERE id = ANY($1::uuid[])`,
    [[EETU, IIDA]],
  ));
  await removeLogin();
  await db.query("INSERT INTO local_identities (id, email) VALUES ($1, $2)", [
    EETUS_ACCOUNT,
    EETUS_EMAIL,
  ]);
  await db.query(
    "INSERT INTO accounts (id, person_id, local_subject, status) VALUES ($1, $2, $1, 'active')",
    [EETUS_ACCOUNT, EETU],
  );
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
  await removeLogin();
  await db.end();
});

/** The profile at the path, signed in, on a phone; with `text`, on a narrow one with large text. */
async function onProfile(signIn, path, run, { text } = {}) {
  const context = await browser.newContext({ viewport: { width: text ? 320 : 390, height: 844 } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text) await setTextSize(page, text);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await signIn(page);
    await page.getByText("Kirjautuneena ").waitFor();
    await page.goto(origin + path, { waitUntil: "networkidle" });
    const main = page.getByRole("main");
    await main.getByRole("heading", { level: 2, name: fi.sections.avatar }).waitFor();
    await run(page, main);
  } finally {
    await context.close();
  }
}
const asPersona = (name) => (page) => page.getByRole("button", { name }).click();
async function asEetu(page) {
  await page.getByRole("textbox", { name: "Sähköposti" }).fill(EETUS_EMAIL);
  await page.keyboard.press("Enter");
}

const save = async (page, main) => {
  await main.getByRole("button", { name: fi.save }).click();
  await main.getByText(fi.saved).waitFor();
};
/** The belt colour of each picture choice: that of the knot, the last thing drawn with one. */
const belts = (main) =>
  main
    .getByRole("radiogroup", { name: fi.avatarChoice.label })
    .locator("svg:has([class*=fill-belt-])")
    .evaluateAll((pictures) =>
      pictures.map((picture) => {
        const parts = [...picture.querySelectorAll("[class*=fill-belt-][class*=stroke-]")];
        return /fill-belt-(\w+)/.exec(parts.at(-1).getAttribute("class"))[1];
      }),
    );
const five = (belt) => Array(5).fill(belt);

/** Nothing is cut off or overlaps, with the bar that sticks over the content laid in its place. */
async function fits(page) {
  await page.addStyleTag({
    content: "* { hyphens: manual !important } [data-action-bar] { position: static !important }",
  });
  assert.deepEqual(await layoutProblems(page), []);
}

describe("The picture and visibility on the profile", () => {
  it("AC-REC-007: Iida chooses the fox with the keyboard, and the belt follows her grade", async () => {
    await onProfile(asPersona("Iida Lehtinen"), "/omat/tiedot", async (page, main) => {
      const group = main.getByRole("radiogroup", { name: fi.avatarChoice.label });
      const radio = (name) => group.getByRole("radio", { name, exact: true });
      assert.equal(await group.getByRole("radio").count(), PICTURES.length);
      for (const name of PICTURES) assert.equal(await radio(name).count(), 1, name);
      assert.equal(await radio("Nimikirjaimet").isChecked(), true);
      assert.deepEqual(await belts(main), five("green"));
      await main.getByText("Vyön väri tulee vyöarvostasi: 3. kyu, vihreä vyö.").waitFor();
      await fits(page);

      await radio("Nimikirjaimet").focus();
      for (let step = 0; step < 4; step++) await page.keyboard.press("ArrowRight");
      assert.equal(await radio("Kettu").isChecked(), true);
      await save(page, main);
      await page.reload({ waitUntil: "networkidle" });
      assert.equal(await radio("Kettu").isChecked(), true);

      await db.query("UPDATE persons SET judo_grade = 'kyu2' WHERE id = $1", [IIDA]);
      await page.reload({ waitUntil: "networkidle" });
      assert.equal(await radio("Kettu").isChecked(), true);
      assert.deepEqual(await belts(main), five("blue"));
      await db.query("UPDATE persons SET judo_grade = NULL WHERE id = $1", [IIDA]);
      await page.reload({ waitUntil: "networkidle" });
      await main.getByText(fi.avatarChoice.noGrade).waitFor();
      assert.deepEqual(await belts(main), five("white"));

      await main.getByText("Nimikirjaimet", { exact: true }).click();
      await save(page, main);
      await page.reload({ waitUntil: "networkidle" });
      assert.equal(await radio("Nimikirjaimet").isChecked(), true);
    });
  });

  it("BR-REC-010: Iida hides and shows her public page", async () => {
    await onProfile(
      asPersona("Iida Lehtinen"),
      "/omat/tiedot",
      async (page, main) => {
        const visible = main.getByRole("switch", { name: fi.publicPage.label });
        await main.getByText(fi.publicPage.hintOwn).waitFor();
        await fits(page);
        for (const expected of [false, true]) {
          await visible.focus();
          await page.keyboard.press("Space");
          await save(page, main);
          await page.reload({ waitUntil: "networkidle" });
          assert.equal(await visible.isChecked(), expected);
        }
      },
      { text: 200 },
    );
  });

  it("AC-REC-008: Sanna changes Eetu's, and Eetu sees both with the reason", async () => {
    await onProfile(asPersona("Sanna Lehtinen"), `/omat/henkilot/${EETU}`, async (page, main) => {
      await main.getByText("Karhu", { exact: true }).click();
      await main.getByRole("switch", { name: fi.publicPage.label }).focus();
      await page.keyboard.press("Space");
      await save(page, main);
    });
    await onProfile(asEetu, "/omat/tiedot", async (page, main) => {
      const part = (name) =>
        main.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });
      const picture = part(fi.sections.avatar);
      await picture.getByText("Karhu, valkoinen vyö").waitFor();
      await picture.getByText(fi.reasons.guardian_only).waitFor();
      const visibility = part(fi.sections.visibility);
      await visibility.getByText(fi.publicPage.off).waitFor();
      await visibility.getByText(fi.reasons.guardian_only).waitFor();
      assert.equal(await picture.getByRole("radio").count(), 0);
      assert.equal(await visibility.getByRole("switch").count(), 0);
      await fits(page);
    });
  });
});
