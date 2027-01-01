// The Pyynnöt page (features/admin-tasks.md §7) against the local stack and its sample clock.
// The named browser scenarios use the real API. Seed rows and test roles are restored afterward.
/* global document */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { after, before, it } from "node:test";
import {
  assertAccessible,
  assertFineAt,
  forgetOpenings,
  id,
  openDatabase,
  openings,
  origin,
  phone,
  signedInAs,
  startBrowser,
  web,
  withRequestRestored,
} from "./admin.mjs";

const PATH = "/yllapito/pyynnot";
const AINO_ACCOUNT = id(4104);
const LEENA_ACCOUNT = id(4106);
const KAISA = id(4008);
const HEIDI = id(4010);
const VEETI = id(4018);
const SOFIA = id(4027);
const VEETI_REQUEST = id(4607);
const SOFIA_REQUEST = id(4608);
const EXPIRED = "2026-10-22T07:00:00Z";
const list = (page) => page.getByRole("list", { name: "Huoltajapyynnöt" });
const heading = (page) => page.getByRole("heading", { level: 1, name: "Pyynnöt" });
const dialog = (page) => page.getByRole("dialog");
const approve = (page, child) =>
  page.getByRole("button", { name: new RegExp(`^Hyväksy: .*${child}$`) });
const focused = (locator) => locator.evaluate((element) => element === document.activeElement);

let browser;
let db;
before(async () => {
  db = openDatabase();
  browser = await startBrowser(["/kirjaudu", "/omat", PATH]);
});
after(async () => {
  await browser?.close();
  await db?.end();
});

async function openRequests(page) {
  await page.goto(origin + PATH);
  await heading(page).waitFor();
  await list(page).waitFor();
}

const names = (page) => list(page).getByRole("link").allTextContents();

it("AC-ADM-021: Pyynnöt reflects live eligibility, in expiration order", async () => {
  await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
    await page.goto(origin + "/yllapito");
    const tabs = page.getByRole("navigation", { name: "Ylläpidon sivut" });
    await tabs.getByRole("link", { name: "Käyttäjät" }).waitFor();
    await tabs.getByRole("link", { name: "Pyynnöt" }).click();
    await list(page).waitFor();
    assert.deepEqual(await names(page), [
      "Veeti Laine",
      "Heidi Laine",
      "Sofia Lindqvist",
      "Petri Honkanen",
    ]);
    assert.equal(
      await tabs.getByRole("link", { name: "Pyynnöt" }).getAttribute("aria-current"),
      "page",
    );
    await page.getByText("3 päivää jäljellä").waitFor();
    await assertFineAt(page);

    const account = randomUUID();
    await db.query(
      "INSERT INTO accounts (id, person_id, local_subject, status) VALUES ($1, $2, $3, 'active')",
      [account, SOFIA, randomUUID()],
    );
    try {
      await openRequests(page);
      assert.deepEqual(await names(page), ["Veeti Laine", "Heidi Laine"]);
      await db.query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [AINO_ACCOUNT]);
      try {
        await openRequests(page);
        assert.deepEqual(await names(page), [
          "Veeti Laine",
          "Heidi Laine",
          "Aino Koskinen",
          "Tiina Koskinen",
        ]);
        await withRequestRestored(db, VEETI_REQUEST, async () => {
          await db.query("UPDATE delegations SET requested_at = $2 WHERE id = $1", [
            VEETI_REQUEST,
            EXPIRED,
          ]);
          await openRequests(page);
          assert.deepEqual(await names(page), ["Aino Koskinen", "Tiina Koskinen"]);
        });
      } finally {
        await db.query("UPDATE accounts SET status = 'active' WHERE id = $1", [AINO_ACCOUNT]);
      }
    } finally {
      await db.query("DELETE FROM accounts WHERE id = $1", [account]);
    }
  });
});

it("AC-ADM-023: the list shows the permitted fields and opening a person is recorded", async () => {
  await forgetOpenings(db, HEIDI);
  const totalOpenings = async () =>
    (
      await db.query(
        "SELECT count(*)::int AS count FROM audit_entries WHERE action = 'person_viewed'",
      )
    ).rows[0].count;
  const before = await totalOpenings();
  await signedInAs(browser, "Kaisa Nieminen", phone, async (page) => {
    await openRequests(page);
    const row = list(page).getByRole("listitem").first();
    await row.getByText("2015 · Tampereen Judo").waitFor();
    await row.getByText("Pyydetty 26.10.2026").waitFor();
    await row.getByText("Päättyy 25.11.2026").waitFor();
    await row
      .getByText("Lapsi ei voi päättää pyynnöstä itse. Lapsella ei ole huoltajaa.")
      .waitFor();
    assert.doesNotMatch(await list(page).innerText(), /@|Sähköposti|Puhelinnumero|\b040/);
    assert.equal(await totalOpenings(), before);
    await assertFineAt(page);
    await row.getByRole("link", { name: "Heidi Laine" }).click();
    await page.getByRole("heading", { level: 1, name: "Heidi Laine" }).waitFor();
    assert.equal(await openings(db, HEIDI), 1);
    await page.getByRole("link", { name: "Takaisin: Pyynnöt" }).click();
    await heading(page).waitFor();
    await list(page).waitFor();
  });
});

it("AC-ADM-024: approving prompts for a verification method and records it in history", async () => {
  await withRequestRestored(db, VEETI_REQUEST, () =>
    signedInAs(browser, "Kaisa Nieminen", phone, async (page, { api }) => {
      await openRequests(page);
      await approve(page, "Veeti Laine").press("Enter");
      const box = dialog(page);
      const confirm = box.getByRole("button", { name: "Hyväksy huoltajaksi" });
      await confirm.waitFor();
      assert.equal(await confirm.isEnabled(), true);

      await confirm.click();
      await box.getByText("Valitse, miten tarkistit asian.").waitFor();
      const first = box.getByRole("radio", { name: "Seuran kautta" });
      assert.equal(await focused(first), true);
      await box.getByText("Muulla tavalla", { exact: true }).click();
      await confirm.click();
      await box.getByText("Kirjoita, miten tarkistit asian.").waitFor();
      assert.equal(
        await focused(box.getByRole("textbox", { name: "Lisätiedot (pakollinen)" })),
        true,
      );
      assert.ok(
        (await api("admin/guardian-requests")).data.items.some(
          ({ id: request }) => request === VEETI_REQUEST,
        ),
      );
      await assertAccessible(page);

      await box.getByText("Puhelimitse", { exact: true }).click();
      await confirm.click();
      await page.getByText("Huoltajapyyntö hyväksyttiin.").waitFor();
      await list(page).waitFor();
      assert.equal(await focused(heading(page)), true);
      assert.deepEqual(await names(page), ["Sofia Lindqvist", "Petri Honkanen"]);
      const history = await api(`users/${VEETI}/history`);
      assert.equal(history.status, 200);
      const approved = history.data.items.find(
        ({ action, after }) => action === "delegation_approved" && after?.check === "phone",
      );
      assert.ok(approved);
      assert.equal(approved.actor.id, KAISA);
    }),
  );
});

it("AC-ADM-025: reject without a reason and refresh a second Administrator’s stale list", async () => {
  const role = randomUUID();
  await db.query(
    "INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')",
    [role, LEENA_ACCOUNT],
  );
  try {
    await withRequestRestored(db, SOFIA_REQUEST, () =>
      signedInAs(browser, "Leena Virtanen", web, async (leena) => {
        await openRequests(leena);
        await signedInAs(browser, "Kaisa Nieminen", web, async (kaisa) => {
          await openRequests(kaisa);
          const reject = kaisa.getByRole("button", { name: /Hylkää: .*Sofia Lindqvist/ });
          await reject.click();
          const box = kaisa.getByRole("alertdialog");
          await box.getByText(/Syytä tai päätöksen tekijää ei kerrota/).waitFor();
          assert.equal(await box.getByRole("textbox").count(), 0);
          await box.getByRole("button", { name: "Hylkää pyyntö" }).click();
          await kaisa.getByText("Huoltajapyyntö hylättiin.").waitFor();
          await list(kaisa).waitFor();
          assert.deepEqual(await names(kaisa), ["Veeti Laine", "Heidi Laine"]);
        });
        await approve(leena, "Sofia Lindqvist").click();
        await dialog(leena).getByText("Puhelimitse", { exact: true }).click();
        await dialog(leena).getByRole("button", { name: "Hyväksy huoltajaksi" }).click();
        await dialog(leena).getByText("Pyyntö on jo ratkaistu tai päättynyt.").waitFor();
        assert.deepEqual(await names(leena), [
          "Veeti Laine",
          "Heidi Laine",
          "Sofia Lindqvist",
          "Petri Honkanen",
        ]);
        await dialog(leena).getByRole("button", { name: "Sulje" }).last().click();
        await dialog(leena).waitFor({ state: "hidden" });
        await list(leena).waitFor();
        assert.deepEqual(await names(leena), ["Veeti Laine", "Heidi Laine"]);
      }),
    );
  } finally {
    await db.query("DELETE FROM federation_roles WHERE id = $1", [role]);
  }
});

it("AC-ADM-025: an expired request is explained and closing reloads the list", async () => {
  await withRequestRestored(db, VEETI_REQUEST, () =>
    signedInAs(browser, "Kaisa Nieminen", phone, async (page) => {
      await openRequests(page);
      await approve(page, "Veeti Laine").click();
      await db.query("UPDATE delegations SET requested_at = $2 WHERE id = $1", [
        VEETI_REQUEST,
        EXPIRED,
      ]);
      await dialog(page).getByText("Puhelimitse", { exact: true }).click();
      await dialog(page).getByRole("button", { name: "Hyväksy huoltajaksi" }).click();
      await dialog(page).getByText("Pyyntö on jo ratkaistu tai päättynyt.").waitFor();
      await page.keyboard.press("Escape");
      await list(page).waitFor();
      assert.deepEqual(await names(page), ["Sofia Lindqvist", "Petri Honkanen"]);
    }),
  );
});

it("shows a retriable error and the English page and dialog", async () => {
  await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
    await page.route("**/admin/guardian-requests", (route) => route.abort());
    await page.goto(origin + "/en" + PATH);
    await page.getByText("Could not load requests.").waitFor();
    await page.unroute("**/admin/guardian-requests");
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("list", { name: "Guardian requests" }).waitFor();
    const opener = page.getByRole("button", { name: /Approve: .*Veeti Laine/ });
    await opener.click();
    await dialog(page).getByRole("button", { name: "Approve as guardian" }).waitFor();
    await assertAccessible(page);
    await page.keyboard.press("Escape");
    await dialog(page).waitFor({ state: "hidden" });
    const label = await opener.getAttribute("aria-label");
    await page.waitForFunction(
      (name) => document.activeElement?.getAttribute("aria-label") === name,
      label,
    );
  });
});

it("shows the empty state when neither seeded request is live", async () => {
  await withRequestRestored(db, VEETI_REQUEST, () =>
    withRequestRestored(db, SOFIA_REQUEST, async () => {
      await db.query("UPDATE delegations SET requested_at = $2 WHERE id = ANY($1::uuid[])", [
        [VEETI_REQUEST, SOFIA_REQUEST],
        EXPIRED,
      ]);
      await signedInAs(browser, "Kaisa Nieminen", phone, async (page) => {
        await page.goto(origin + PATH);
        await page.getByText("Ei odottavia pyyntöjä").waitFor();
        assert.equal(await list(page).count(), 0);
        await assertFineAt(page);
      });
    }),
  );
});

it("AC-ADM-030: a separate family group supports verified approval and refreshes after a family decision", async () => {
  const ainoRequest = id(4602);
  const aino = id(4004);
  const topiasRequest = id(4691);
  const topias = id(4029);
  const responseGroup = (page) => page.getByRole("list", { name: "Odottaa perhettä" });
  await db.query(
    `INSERT INTO delegations (id, delegate_person_id, subject_person_id, type, status,
       requested_by_account_id, requested_at, created_at, updated_at)
     VALUES ($1, $2, $3, 'guardian', 'requested', $4, $5, $5, $5)`,
    [topiasRequest, HEIDI, topias, id(4110), "2026-11-20T10:00:00Z"],
  );
  try {
    await withRequestRestored(db, ainoRequest, async () => {
      const screenshotDir = process.env.JUDOKISA_1087_SCREENSHOTS;
      if (screenshotDir) {
        await mkdir(screenshotDir, { recursive: true });
        for (const viewport of [phone, web]) {
          await signedInAs(browser, "Kaisa Nieminen", viewport, async (page) => {
            await openRequests(page);
            await responseGroup(page).getByText("Voi hyväksyä: Juha Räsänen").waitFor();
            await assertFineAt(page);
            await page.screenshot({
              path: `${screenshotDir}/family-requests-${viewport.width}.png`,
              fullPage: true,
            });
          });
        }
      }
      await signedInAs(browser, "Kaisa Nieminen", phone, async (page, { api }) => {
        await openRequests(page);
        const family = responseGroup(page);
        const ainoRow = family.getByRole("listitem").filter({ hasText: "Tiina Koskinen" });
        const topiasRow = family.getByRole("listitem").filter({ hasText: "Heidi Laine" });
        await ainoRow.getByText("Voi hyväksyä: Aino Koskinen", { exact: true }).waitFor();
        await ainoRow.getByText("Päättyy 18.12.2026").waitFor();
        await topiasRow.getByText("Voi hyväksyä: Juha Räsänen", { exact: true }).waitFor();
        await topiasRow.getByText("Päättyy 20.12.2026").waitFor();
        assert.doesNotMatch(await family.innerText(), /@|Sähköposti|Puhelinnumero/);
        assert.deepEqual((await api("admin/tasks")).data.items, [
          { kind: "guardian_request", count: 2 },
        ]);
        await assertFineAt(page);

        await approve(page, "Aino Koskinen").press("Enter");
        const box = dialog(page);
        const confirm = box.getByRole("button", { name: "Hyväksy huoltajaksi" });
        await confirm.click();
        await box.getByText("Valitse, miten tarkistit asian.").waitFor();
        await box.getByText("Puhelimitse", { exact: true }).click();
        await confirm.click();
        await page.getByText("Huoltajapyyntö hyväksyttiin.").waitFor();
        await ainoRow.waitFor({ state: "hidden" });
        const { data: history } = await api(`users/${aino}/history`);
        assert.ok(
          history.items.some(
            ({ action, actor, after, occurredAt }) =>
              action === "delegation_approved" &&
              actor.id === KAISA &&
              after?.check === "phone" &&
              occurredAt.startsWith("2026-11-22T08:"),
          ),
        );

        const before = (await api("admin/guardian-requests?group=family")).data;
        const request = before.items.find(({ id: requestId }) => requestId === topiasRequest);
        assert.ok(request);
        await signedInAs(browser, "Juha Räsänen", web, async (_page, { api: familyApi }) => {
          assert.equal(
            (
              await familyApi(`delegations/${topiasRequest}/approve`, {
                method: "POST",
                version: request.version,
              })
            ).status,
            200,
          );
        });
        await family.getByRole("button", { name: /Hylkää: .*Topias Räsänen/ }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Hylkää pyyntö" }).click();
        await dialog(page).getByText("Pyyntö on jo ratkaistu tai päättynyt.").waitFor();
        await page.keyboard.press("Escape");
        await page.getByText("Ei perheen päätettävissä olevia pyyntöjä").waitFor();
        await list(page).waitFor();
        assert.equal(await focused(heading(page)), true);
        assert.deepEqual((await api("admin/tasks")).data.items, [
          { kind: "guardian_request", count: 2 },
        ]);
      });
    });
  } finally {
    await db.query("DELETE FROM delegations WHERE id = $1", [topiasRequest]);
  }
});
