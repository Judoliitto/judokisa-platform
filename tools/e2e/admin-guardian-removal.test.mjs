// Removing a guardian and reading pending requests through the real local API (slice 9b).
/* global document */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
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
} from "./admin.mjs";

const EETU = id(4001);
const IIDA = id(4002);
const AINO = id(4004);
const HEIDI = id(4010);
const VEETI = id(4018);
const SANNA_ACCOUNT = id(4100);
const LEENA_ACCOUNT = id(4106);
const SANNA_LINK = id(4600);
const NOW = "2026-11-22T08:00:00Z";
const family = (page) => section(page, "Perhe ja edustajat");
const remove = (page, name) =>
  family(page).getByRole("button", { name: "Poista huoltaja: " + name });
const dialog = (page) => page.getByRole("alertdialog", { name: "Poistetaanko huoltaja?" });
const eetu = (page) => openPerson(page, EETU, "Eetu Lehtinen");
const alone = "Eetu Lehtinen jää ilman huoltajaa, joka voi kirjautua.";
const post = (api, link, version) => api(`delegations/${link}/revoke`, { method: "POST", version });

let browser;
let db;

before(async () => {
  db = openDatabase();
  browser = await startBrowser(["/kirjaudu", "/omat", `/yllapito/henkilot/${EETU}`]);
});

after(async () => {
  await browser?.close();
  await db?.end();
});

async function restoreSannaLink(run) {
  const {
    rows: [saved],
  } = await db.query("SELECT updated_at FROM delegations WHERE id = $1", [SANNA_LINK]);
  try {
    await run();
  } finally {
    await db.query(
      `UPDATE delegations SET status = 'active', ended_at = NULL, end_reason = NULL,
         ended_by_account_id = NULL, updated_at = $2 WHERE id = $1`,
      [SANNA_LINK, saved.updated_at],
    );
  }
}

it("AC-ADM-026: warns, removes the guardian, and refreshes the family and history", async () => {
  const invitation = randomUUID();
  const token = randomUUID();
  await db.query(
    `INSERT INTO action_tokens (id, purpose, subject_id, expires_at, created_at, updated_at)
       VALUES ($1, 'claim_invitation', $2, $3::timestamptz + interval '14 days', $3, $3)`,
    [token, EETU, NOW],
  );
  try {
    await db.query(
      `INSERT INTO claim_invitations
         (id, person_id, kind, email, invited_by_account_id, token_id, status, created_at, updated_at)
       VALUES ($1, $2, 'guardian_invite', 'eetu.lehtinen@example.com', $3, $4, 'pending', $5, $5)`,
      [invitation, EETU, SANNA_ACCOUNT, token, NOW],
    );
    await restoreSannaLink(async () => {
      await signedInAs(browser, "Kaisa Nieminen", phone, async (page, { api }) => {
        await eetu(page);
        await assertFineAt(page);
        const button = remove(page, "Sanna Lehtinen");
        await button.focus();
        await page.keyboard.press("Enter");
        const sheet = dialog(page);
        await sheet.getByText(alone).waitFor();
        await sheet.getByText("Lapsen ilmoittautumiset pysyvät ennallaan.").waitFor();
        await sheet
          .getByText("Huoltajan tekemä kutsu lapsen omiin tunnuksiin lakkaa toimimasta.")
          .waitFor();
        await sheet.getByText(/poistetulle huoltajalle/).waitFor();
        await assertAccessible(page);
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
        assert.ok(await button.evaluate((element) => element === document.activeElement));
        await button.click();
        await sheet.getByRole("button", { name: "Poista huoltaja", exact: true }).click();
        await family(page).getByText("Huoltaja poistettiin.").waitFor();
        assert.equal(await button.count(), 0);
        const familyHeading = family(page).getByRole("heading", {
          name: "Voi toimia hänen puolestaan",
        });
        assert.ok(await familyHeading.evaluate((element) => element === document.activeElement));
        await history(page)
          .getByRole("list", { name: "Muutoshistoria" })
          .getByText("Huoltajuus päättyi: Sanna Lehtinen")
          .first()
          .waitFor();
        assert.equal((await api(`users/${EETU}`)).data.claimInvitation, null);
      });

      await signedInAs(browser, "Sanna Lehtinen", web, async (_page, { api }) => {
        assert.equal((await api(`persons/${EETU}`)).status, 404);
      });
    });
  } finally {
    await db.query("DELETE FROM claim_invitations WHERE id = $1", [invitation]);
    await db.query("DELETE FROM action_tokens WHERE id = $1", [token]);
  }
});

it("AC-ADM-026: a teenager's login removes the warning, an under-13 login does not", async () => {
  const account = randomUUID();
  await db.query(
    "INSERT INTO accounts (id, person_id, local_subject, status) VALUES ($1, $2, $1, 'active')",
    [account, EETU],
  );
  try {
    await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
      await openPerson(page, IIDA, "Iida Lehtinen");
      await remove(page, "Sanna Lehtinen").click();
      await dialog(page)
        .getByText(/Iida Lehtinen/)
        .first()
        .waitFor();
      assert.equal(
        await dialog(page)
          .getByText(/jää ilman huoltajaa/)
          .count(),
        0,
      );
      assert.equal(
        await dialog(page)
          .getByText(/lapselle itselleen/)
          .count(),
        1,
      );
      await page.keyboard.press("Escape");
      await eetu(page);
      await remove(page, "Sanna Lehtinen").click();
      await dialog(page).getByText(alone).waitFor();
    });
  } finally {
    await db.query("DELETE FROM accounts WHERE id = $1", [account]);
  }
});

it("AC-ADM-027: involved Administrators see a reason and only another Administrator can remove the guardian", async () => {
  const katjaLink = id(4695);
  const leenaLink = id(4696);
  const sannaRole = randomUUID();
  const leenaRole = randomUUID();
  try {
    await db.query(
      `INSERT INTO federation_roles (id, account_id, role)
       VALUES ($1, $2, 'administrator'), ($3, $4, 'administrator')`,
      [sannaRole, SANNA_ACCOUNT, leenaRole, LEENA_ACCOUNT],
    );
    await db.query(
      `INSERT INTO delegations (id, subject_person_id, delegate_person_id, type, status,
          requested_by_account_id, requested_at, verification_method, approved_at, created_at, updated_at)
       VALUES ($1, $2, $3, 'guardian', 'active', $4, $5, 'created_person', $5, $5, $5),
              ($6, $2, $7, 'guardian', 'requested', $8, $5, NULL, NULL, $5, $5)`,
      [katjaLink, EETU, id(4015), id(4115), NOW, leenaLink, id(4006), LEENA_ACCOUNT],
    );
    await restoreSannaLink(async () => {
      await signedInAs(browser, "Sanna Lehtinen", web, async (page, { api }) => {
        await eetu(page);
        await family(page)
          .getByText(/Oman huoltajuutesi voit lopettaa Omat-sivun kautta/)
          .waitFor();
        assert.equal(
          await family(page)
            .getByRole("button", { name: /^Poista huoltaja/ })
            .count(),
          0,
        );
        const version = (await api(`users/${EETU}`)).data.delegates.find(
          ({ id }) => id === katjaLink,
        ).version;
        assert.equal((await post(api, katjaLink, version)).status, 403);
        await page.goto(origin + "/omat/henkilot");
        await page.getByRole("button", { name: "Lopeta huoltajuus: Eetu Lehtinen" }).click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: "Lopeta huoltajuus" })
          .click();
        await page
          .getByRole("button", { name: "Lopeta huoltajuus: Eetu Lehtinen" })
          .waitFor({ state: "hidden" });
        assert.equal((await post(api, katjaLink, version)).status, 403);
        await eetu(page);
        await family(page)
          .getByText(/Pyydä toista pääkäyttäjää/)
          .waitFor();
        assert.equal(await remove(page, "Katja Salonen").count(), 0);
      });
      await signedInAs(browser, "Leena Virtanen", web, async (page, { api }) => {
        await eetu(page);
        await family(page)
          .getByText(/Pyydä toista pääkäyttäjää/)
          .waitFor();
        const version = (await api(`users/${EETU}`)).data.delegates.find(
          ({ id }) => id === katjaLink,
        ).version;
        assert.equal((await post(api, katjaLink, version)).status, 403);
      });
      await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
        await eetu(page);
        await remove(page, "Katja Salonen").click();
        await dialog(page).getByRole("button", { name: "Poista huoltaja", exact: true }).click();
        await family(page).getByText("Huoltaja poistettiin.").waitFor();
        assert.equal(await remove(page, "Katja Salonen").count(), 0);
      });
    });
  } finally {
    await db.query("DELETE FROM delegations WHERE id = ANY($1)", [[katjaLink, leenaLink]]);
    await db.query("DELETE FROM federation_roles WHERE id = ANY($1)", [[sannaRole, leenaRole]]);
  }
});

it("shows who may decide a pending request and links to the Administrator queue", async () => {
  await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
    await openPerson(page, AINO, "Aino Koskinen");
    await family(page).getByText("Aino Koskinen voi päättää pyynnöstä itse.").waitFor();
    assert.equal(await family(page).getByRole("link", { name: "Siirry pyyntöihin" }).count(), 0);
    await openPerson(page, VEETI, "Veeti Laine");
    await family(page).getByText("Vain pääkäyttäjä voi päättää tästä pyynnöstä.").waitFor();
    await family(page).getByRole("link", { name: "Siirry pyyntöihin" }).click();
    await page.getByRole("heading", { level: 1, name: "Pyynnöt" }).waitFor();
    await openPerson(page, HEIDI, "Heidi Laine");
    await family(page).getByText("Vain pääkäyttäjä voi päättää tästä pyynnöstä.").waitFor();
    assert.equal(await family(page).getByRole("link", { name: "Siirry pyyntöihin" }).count(), 1);
  });
});
