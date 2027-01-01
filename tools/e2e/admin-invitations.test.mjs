// The Administrator's invitation and guardian checks through the local browser flow (slice 9b).
/* global document, fetch */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { after, before, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { derivedUrls, localEnv } from "../dev/lib.mjs";
import {
  assertAccessible,
  assertFineAt,
  history,
  id,
  openDatabase,
  openPerson,
  origin,
  phone,
  section,
  signedInAs,
  startBrowser,
  web,
  withRequestRestored,
} from "./admin.mjs";

const LAURI = id(4024);
const SOFIA = id(4027);
const VEETI = id(4018);
const VEETI_REQUEST = id(4607);
const EMAIL = "lauri.peltonen@example.com";
const USED = "kaisa.nieminen@example.com";
const { JUDOKISA_MAILPIT_URL: capture } = derivedUrls(localEnv());
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const login = (page) => section(page, "Tunnus");
const dialog = (page) => page.getByRole("dialog");
const person = (page) => openPerson(page, LAURI, "Lauri Peltonen");
const snapshots = process.env.JUDOKISA_905_SCREENSHOTS;

let browser;
let db;

before(async () => {
  db = openDatabase();
  browser = await startBrowser(["/kirjaudu", "/omat", "/kutsu", `/yllapito/henkilot/${LAURI}`]);
});

after(async () => {
  await browser?.close();
  await db?.end();
});

async function cleanLauri() {
  await db.query(
    "DELETE FROM action_tokens WHERE id IN (SELECT token_id FROM claim_invitations WHERE person_id = $1)",
    [LAURI],
  );
  await db.query("DELETE FROM claim_invitations WHERE person_id = $1", [LAURI]);
  await db.query(
    "DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE person_id = $1)",
    [LAURI],
  );
  await db.query("DELETE FROM accounts WHERE person_id = $1", [LAURI]);
  await db.query("DELETE FROM local_identities WHERE email = $1", [EMAIL]);
}

async function captured(to = EMAIL) {
  const response = await fetch(`${capture}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
  assert.ok(response.ok);
  return (await response.json()).messages ?? [];
}

async function capturedLink(act) {
  const seen = new Set((await captured()).map(({ ID }) => ID));
  await act();
  for (let attempt = 0; attempt < 60; attempt++) {
    for (const { ID } of await captured()) {
      if (seen.has(ID)) continue;
      const response = await fetch(`${capture}/api/v1/message/${ID}`);
      const { Text } = await response.json();
      const token = /\/kutsu#([\w-]+)/.exec(Text)?.[1];
      if (token) {
        assert.ok(
          Text.includes(`${origin}/kutsu#${token}`),
          "The invitation uses the current site origin.",
        );
        return token;
      }
    }
    await sleep(500);
  }
  assert.fail("The local invitation capture did not arrive.");
}

async function create(page, label) {
  await button(login(page), label).click();
  const box = dialog(page);
  await box.getByLabel("Kutsuttavan sähköpostiosoite").fill(EMAIL);
  await box.getByText("Puhelimitse", { exact: true }).click();
  await button(box, "Tee kutsu").click();
  await box.waitFor({ state: "hidden" });
  await login(page).getByText("Kutsu odottaa").waitFor();
}

async function checkLanding(token, heading, accept = false) {
  const page = await browser.newPage({ viewport: phone });
  try {
    await page.goto(`${origin}/kutsu#${token}`, { waitUntil: "networkidle" });
    await page.getByRole("heading", { level: 1, name: heading, exact: true }).waitFor();
    if (accept) {
      await page.getByLabel("Sähköpostiosoite").fill(EMAIL);
      await button(page, "Jatka sähköpostilla").click();
      await page.waitForURL(`${origin}/omat`);
    }
  } finally {
    await page.close();
  }
}

it("AC-ADM-024 and AC-ADM-028: the request, verification, invitation and own-login flow", async () => {
  await withRequestRestored(db, VEETI_REQUEST, () =>
    signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
      await section(page, "Pääkäyttäjän päätöstä odottaa")
        .getByRole("link", { name: "2 huoltajapyyntöä" })
        .click();
      await page.getByRole("button", { name: /Hyväksy.*Veeti Laine/ }).click();
      const box = page.getByRole("dialog", { name: "Hyväksytäänkö Heidi Laine huoltajaksi?" });
      await box.getByText("Puhelimitse", { exact: true }).click();
      await box.getByRole("textbox", { name: "Lisätiedot (valinnainen)" }).fill("Tarkistettu.");
      await button(box, "Hyväksy huoltajaksi").click();
      await page.getByText("Huoltajapyyntö hyväksyttiin.").waitFor();
      await openPerson(page, VEETI, "Veeti Laine");
      await history(page)
        .getByText(/Huoltajuus alkoi: Heidi Laine.*Puhelimitse.*Tarkistettu/)
        .first()
        .waitFor();
    }),
  );

  await cleanLauri();
  try {
    await signedInAs(browser, "Kaisa Nieminen", web, async (page, { api }) => {
      await person(page);
      const before = (await captured()).length;
      const missing = await api(`persons/${LAURI}/claim-invitations`, {
        method: "POST",
        headers: { "idempotency-key": randomUUID() },
        body: { email: EMAIL },
      });
      assert.equal(missing.status, 422);
      assert.equal((await api(`users/${LAURI}`)).data.claimInvitation, null);
      assert.equal((await captured()).length, before);

      await button(login(page), "Kutsu omiin tunnuksiin").press("Enter");
      const box = dialog(page);
      await box.getByLabel("Kutsuttavan sähköpostiosoite").fill(EMAIL);
      await button(box, "Tee kutsu").click();
      await box.getByText("Valitse, miten tarkistit asian.").waitFor();
      assert.ok(
        await box
          .getByRole("radio", { name: "Seuran kautta" })
          .evaluate((element) => element === document.activeElement),
      );
      await page.keyboard.press("Escape");
      await box.waitFor({ state: "hidden" });

      const first = await capturedLink(() => create(page, "Kutsu omiin tunnuksiin"));
      await login(page).getByText("Kutsu tehty", { exact: true }).waitFor();
      await login(page).getByText("Voimassa asti", { exact: true }).waitFor();
      await login(page).getByText("22.11.2026", { exact: true }).waitFor();
      await login(page).getByText("6.12.2026", { exact: true }).waitFor();
      assert.ok(!(await login(page).innerText()).includes(EMAIL));
      if (snapshots) {
        await mkdir(snapshots, { recursive: true });
        for (const viewport of [phone, web]) {
          await page.setViewportSize(viewport);
          await login(page).evaluate((element) => element.scrollIntoView({ block: "center" }));
          await page.screenshot({ path: `${snapshots}/kutsu-odottaa-${viewport.width}.png` });
        }
      }

      const next = await capturedLink(() => create(page, "Uusi kutsu"));
      await checkLanding(first, "Kutsu on peruttu");
      await button(login(page), "Peru kutsu").click();
      await button(page.getByRole("alertdialog", { name: "Peru kutsu?" }), "Peru kutsu").click();
      await login(page).getByText("Kutsu on peruttu. Linkki ei enää toimi.").waitFor();
      await checkLanding(next, "Kutsu on peruttu");
      const expired = await capturedLink(() => create(page, "Kutsu omiin tunnuksiin"));
      await db.query(
        "UPDATE action_tokens SET expires_at = '2026-11-21T00:00:00Z' WHERE id IN (SELECT token_id FROM claim_invitations WHERE person_id = $1 AND status = 'pending')",
        [LAURI],
      );
      await checkLanding(expired, "Kutsu on vanhentunut");
      await person(page);
      const final = await capturedLink(() => create(page, "Kutsu omiin tunnuksiin"));
      await checkLanding(final, "Tee omat tunnukset", true);
      await person(page);
      for (const event of [
        "Kutsu omiin tunnuksiin tehtiin. Tarkistettu: Puhelimitse.",
        "Kutsu peruttiin",
        "Kutsu vanhentui",
        "Kutsu hyväksyttiin",
      ]) {
        await history(page).getByText(event, { exact: true }).first().waitFor();
      }
      assert.equal(
        await history(page)
          .getByRole("table")
          .getByText(/Kutsu omiin tunnuksiin tehtiin.*Puhelimitse/)
          .count(),
        4,
      );
      assert.ok(!(await history(page).innerText()).includes(EMAIL));

      await openPerson(page, SOFIA, "Sofia Lindqvist");
      const usedBefore = (await captured(USED)).length;
      await button(login(page), "Kutsu omiin tunnuksiin").click();
      await box
        .getByText("Huoltajien oikeudet säilyvät. Huoltajille kerrotaan kutsusta.")
        .waitFor();
      await box.getByText(/kenet hyväksyy huoltajakseen/).waitFor();
      await box.getByLabel("Kutsuttavan sähköpostiosoite").fill(USED);
      await box.getByText("Puhelimitse", { exact: true }).click();
      await button(box, "Tee kutsu").click();
      await box
        .getByText("Tällä osoitteella on jo tunnus. Anna osoite, jolla ei ole tunnusta.")
        .waitFor();
      assert.equal((await api(`users/${SOFIA}`)).data.claimInvitation, null);
      assert.equal((await captured(USED)).length, usedBefore);
    });
  } finally {
    await cleanLauri();
  }
});

for (const viewport of [phone, web]) {
  it(`AC-ADM-028: the invitation controls and dialog are accessible at ${viewport.width} px`, async () => {
    await signedInAs(browser, "Kaisa Nieminen", viewport, async (page) => {
      await openPerson(page, SOFIA, "Sofia Lindqvist");
      const trigger = button(login(page), "Kutsu omiin tunnuksiin");
      await assertFineAt(page);
      await trigger.press("Enter");
      const box = dialog(page);
      await box.getByLabel("Miten tarkistit osoitteen?").first().waitFor();
      await assertAccessible(page);
      if (snapshots) await page.screenshot({ path: `${snapshots}/kutsu-${viewport.width}.png` });
      await page.keyboard.press("Escape");
      await box.waitFor({ state: "hidden" });
      assert.ok(await trigger.evaluate((element) => element === document.activeElement));
    });
  });
}
