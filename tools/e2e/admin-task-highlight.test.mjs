// The Administration highlight on real pages, with failure and slow-response variants.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
import {
  assertAccessible,
  assertFineAt,
  id,
  openDatabase,
  origin,
  phone,
  signedInAs,
  startBrowser,
  web,
  withRequestRestored,
} from "./admin.mjs";
import { setTextSize } from "./checks.mjs";

const PATH = "/yllapito/pyynnot";
const VIDEO = "/kilpailut/lahden-marraskuun-judo-2026/video";
const TASKS = "**/api/v1/admin/tasks";
const LEENA_ACCOUNT = id(4106);
const VEETI_REQUEST = id(4607);
const SOFIA_REQUEST = id(4608);
const EMMA = id(4026);

const banner = (page) => page.getByRole("banner");
const adminLink = (page, count) =>
  banner(page).getByRole("link", {
    name: count ? new RegExp(`^Ylläpito.*${count} odottaa päätöstä$`) : "Ylläpito",
    exact: !count,
  });
const notice = (page) => page.getByRole("region", { name: "Pääkäyttäjän päätöstä odottaa" });
const requestTab = (page, count) =>
  page.getByRole("navigation", { name: "Ylläpidon sivut" }).getByRole("link", {
    name: count ? new RegExp(`^Pyynnöt.*${count} odottaa päätöstä$`) : "Pyynnöt",
    exact: !count,
  });

let browser;
let db;
before(async () => {
  db = openDatabase();
  browser = await startBrowser(["/kirjaudu", "/omat", PATH, VIDEO]);
});
after(async () => {
  await browser?.close();
  await db?.end();
});

async function withLeenaAdmin(run) {
  const role = randomUUID();
  await db.query(
    "INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')",
    [role, LEENA_ACCOUNT],
  );
  try {
    await run();
  } finally {
    await db.query("DELETE FROM federation_roles WHERE id = $1", [role]);
  }
}

it("AC-ADM-019: Administrators see the count and it clears after decisions and on return", async () => {
  await withLeenaAdmin(() =>
    withRequestRestored(db, VEETI_REQUEST, () =>
      withRequestRestored(db, SOFIA_REQUEST, () =>
        signedInAs(browser, "Leena Virtanen", web, async (leena) => {
          await adminLink(leena, 2).waitFor();
          await leena.getByRole("link", { name: "Kilpailut" }).first().click();
          await leena.waitForURL(origin + "/");
          await adminLink(leena, 2).waitFor();
          await signedInAs(browser, "Kaisa Nieminen", web, async (kaisa) => {
            await adminLink(kaisa, 2).waitFor();
            await assertAccessible(kaisa);
            await kaisa.setViewportSize(phone);
            await assertFineAt(kaisa);
            const menuButton = (scope) =>
              scope.getByRole("button", { name: "Valikko, Ylläpidossa 2 odottaa päätöstä" });
            await menuButton(kaisa.locator("[data-bottom-nav]")).click();
            const sheet = kaisa.getByRole("dialog", { name: "Valikko" });
            await sheet.getByRole("link", { name: /Ylläpito.*2 odottaa päätöstä/ }).waitFor();
            await assertAccessible(kaisa);
            await kaisa.keyboard.press("Escape");
            await kaisa.goto(origin + VIDEO);
            await menuButton(banner(kaisa)).waitFor();
            assert.equal(await kaisa.locator("[data-bottom-nav]").count(), 0);

            await kaisa.goto(origin + "/omat");
            await kaisa.setViewportSize(web);
            await notice(kaisa).getByRole("link", { name: "2 huoltajapyyntöä" }).click();
            await kaisa.waitForURL(origin + PATH);
            await requestTab(kaisa, 2).waitFor();
            await kaisa.getByRole("button", { name: /Hylkää: .*Sofia Lindqvist/ }).click();
            await kaisa
              .getByRole("alertdialog")
              .getByRole("button", { name: "Hylkää pyyntö" })
              .click();
            await adminLink(kaisa, 1).waitFor();
            await requestTab(kaisa, 1).waitFor();
            await kaisa.getByRole("button", { name: /Hyväksy: .*Veeti Laine/ }).click();
            const approval = kaisa.getByRole("dialog");
            await approval.getByText("Puhelimitse", { exact: true }).click();
            await approval.getByRole("button", { name: "Hyväksy huoltajaksi" }).click();
            await adminLink(kaisa, 0).waitFor();
            await requestTab(kaisa, 0).waitFor();

            await leena.goBack();
            await leena.waitForURL(origin + "/omat");
            await adminLink(leena, 0).waitFor();
            await leena.getByRole("heading", { name: "Ilmoittautumiset" }).waitFor();
            assert.equal(await notice(leena).count(), 0);
          });
        }),
      ),
    ),
  );
});

it("AC-ADM-020: other roles never read the count and both operations return 403", async () => {
  for (const persona of ["Petri Honkanen", "Antti Salo", "Sanna Lehtinen"]) {
    await signedInAs(browser, persona, web, async (page, { adminTaskReads, api }) => {
      await page.goto(origin, { waitUntil: "networkidle" });
      await banner(page).getByRole("button", { name: persona }).waitFor();
      assert.equal(
        await banner(page)
          .getByRole("link", { name: /^Ylläpito/ })
          .count(),
        0,
      );
      assert.deepEqual(adminTaskReads, []);
      assert.equal((await api("admin/tasks")).status, 403);
      assert.equal((await api("admin/guardian-requests")).status, 403);
    });
  }
});

it("AC-ADM-020: a failed read clears navigation badges and leaves Omat usable", async () => {
  await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
    await adminLink(page, 2).waitFor();
    await page.route(TASKS, (route) => route.abort());
    await page.getByRole("link", { name: "Kilpailut" }).first().click();
    await page.waitForURL(origin + "/");
    await adminLink(page, 0).waitFor();
    await page.getByRole("link", { name: "Omat", exact: true }).first().click();
    await page.getByRole("heading", { name: "Ilmoittautumiset" }).waitFor();
    assert.equal(await notice(page).count(), 0);
    assert.equal(await page.getByRole("alert").count(), 0);
  });
});

it("AC-ADM-019: a slow count moves no existing navigation or Omat content", async () => {
  await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
    const { promise, resolve } = Promise.withResolvers();
    await page.route(TASKS, async (route) => {
      await promise;
      await route.continue();
    });
    try {
      await page.reload({ waitUntil: "domcontentloaded" });
      await adminLink(page, 0).waitFor();
      const registrations = page.getByRole("heading", { name: "Ilmoittautumiset" });
      await registrations.waitFor();
      const position = await registrations.boundingBox();
      const navigation = banner(page).getByRole("navigation", { name: "Päävalikko" });
      const links = () =>
        navigation
          .getByRole("link")
          .evaluateAll((nodes) =>
            nodes.map((node) => [
              node.getBoundingClientRect().x,
              node.getBoundingClientRect().width,
            ]),
          );
      const before = await links();
      resolve();
      await adminLink(page, 2).waitFor();
      assert.equal(await notice(page).count(), 0);
      assert.deepEqual(await registrations.boundingBox(), position);
      assert.deepEqual(await links(), before);
    } finally {
      resolve();
    }
  });
});

it("AC-ADM-019: the header Valikko count fits at 320 px with text at 200 %", async () => {
  const narrow = { width: 320, height: 844 };
  await signedInAs(browser, "Kaisa Nieminen", narrow, async (page) => {
    await setTextSize(page, 200);
    const { promise, resolve } = Promise.withResolvers();
    await page.route(TASKS, async (route) => {
      await promise;
      await route.fulfill({ json: { items: [{ kind: "guardian_request", count: 112 }] } });
    });
    try {
      await page.goto(origin + "/hallinta/kilpailut/uusi", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Luo luonnos" }).waitFor();
      const before = banner(page).getByRole("button", { name: "Valikko", exact: true });
      const position = await before.boundingBox();
      assert.ok(position);
      resolve();
      const after = banner(page).getByRole("button", { name: /Valikko.*112 odottaa päätöstä/ });
      await after.getByText("99+", { exact: true }).waitFor();
      assert.match(await after.innerText(), /Valikko$/);
      assert.deepEqual(await after.boundingBox(), position);
      await assertFineAt(page);
    } finally {
      resolve();
    }
  });
});

it("AC-ADM-019: the English notice opens the English request list", async () => {
  await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
    await page.goto(origin + "/en/omat");
    await banner(page)
      .getByRole("link", { name: /Administration.*2 tasks awaiting a decision/ })
      .waitFor();
    await page.getByRole("link", { name: "2 guardian requests" }).click();
    await page.waitForURL(origin + "/en" + PATH);
    await page
      .getByRole("navigation", { name: "Administration pages" })
      .getByRole("link", { name: /Requests.*2 tasks awaiting a decision/ })
      .waitFor();
    await assertAccessible(page);
  });
});

it("AC-ADM-022: the list and highlight exclude an Administrator’s own family involvement", async () => {
  const kaisaRequest = id(4697);
  const heidiRequest = id(4698);
  const insert = (request, person, account) =>
    db.query(
      `INSERT INTO delegations (id, subject_person_id, delegate_person_id, type, status,
          requested_by_account_id, requested_at, created_at, updated_at)
       VALUES ($1, $2, $3, 'guardian', 'requested', $4, $5, $5, $5)`,
      [request, EMMA, person, account, "2026-11-20T08:00:00Z"],
    );
  const emmaRows = (page) => page.getByRole("link", { name: "Emma Nieminen", exact: true });
  await withLeenaAdmin(async () => {
    try {
      await insert(kaisaRequest, id(4008), id(4108));
      await signedInAs(browser, "Kaisa Nieminen", web, async (kaisa) => {
        await signedInAs(browser, "Leena Virtanen", web, async (leena) => {
          const check = async (count) => {
            for (const [page, expected] of [
              [kaisa, 2],
              [leena, count],
            ]) {
              await page.goto(origin + PATH);
              await adminLink(page, expected).waitFor();
              await requestTab(page, expected).waitFor();
              await page.getByRole("list", { name: "Huoltajapyynnöt" }).waitFor();
              assert.equal(await emmaRows(page).count(), expected === 2 ? 0 : count - 2);
            }
          };
          await check(3);
          await insert(heidiRequest, id(4010), id(4110));
          await check(4);
        });
      });
    } finally {
      await db.query("DELETE FROM delegations WHERE id = ANY($1::uuid[])", [
        [kaisaRequest, heidiRequest],
      ]);
    }
  });
});
