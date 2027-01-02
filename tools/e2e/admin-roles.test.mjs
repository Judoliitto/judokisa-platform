// Federation roles and account status on a person's page (features/admin.md §7: AC-ADM-008 to
// AC-ADM-010, AC-ADM-012, AC-ADM-013 and AC-ADM-016), and flow F10 from the search to the history,
// against the running local stack started with the sample data's "today" (README.md). The roles,
// the accounts' status and Jari Mäkelä's phone number are put back; the audit entries stay.
/* global document, localStorage, sessionStorage, history, window */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, describe, it } from "node:test";
import {
  assertAccessible,
  assertFineAt,
  history as historyOf,
  historyTexts,
  id,
  openDatabase,
  forgetOpenings,
  openings,
  openPerson,
  origin,
  phone,
  section,
  signedInAs,
  startBrowser,
  web,
} from "./admin.mjs";

const SANNA = id(4000);
const EETU = id(4001);
const IIDA = id(4002);
const JARI = id(4005);
const LEENA = id(4006);
const KAISA = id(4008);
const ANTTI = id(4009);
const HEIDI = id(4010);
const accountOf = (personId) => id(Number(personId.slice(-12)) + 100);
/** No sample person has done anything like this. */
const REASON = "Keksitty esimerkkisyy";

let browser;
let db;
let kept;

before(async () => {
  db = openDatabase();
  const rows = async (sql) => (await db.query(sql)).rows;
  kept = {
    roles: await rows("SELECT * FROM federation_roles"),
    accounts: await rows(
      "SELECT id, status, blacklisted_at, blacklist_reason, deactivated_at FROM accounts",
    ),
    phone: (await db.query("SELECT phone FROM persons WHERE id = $1", [JARI])).rows[0].phone,
  };
  browser = await startBrowser(["/kirjaudu", "/omat", `/yllapito/henkilot/${EETU}`]);
});

async function restore() {
  await db.query("DELETE FROM federation_roles");
  for (const row of kept.roles) {
    await db.query(
      `INSERT INTO federation_roles (id, account_id, role, granted_by_account_id, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [row.id, row.account_id, row.role, row.granted_by_account_id, row.created_at],
    );
  }
  for (const row of kept.accounts) {
    await db.query(
      `UPDATE accounts SET status = $2, blacklisted_at = $3, blacklist_reason = $4,
                           deactivated_at = $5 WHERE id = $1`,
      [row.id, row.status, row.blacklisted_at, row.blacklist_reason, row.deactivated_at],
    );
  }
  await db.query("UPDATE persons SET phone = $2 WHERE id = $1", [JARI, kept.phone]);
}

afterEach(async () => {
  if (kept) await restore();
});

after(async () => {
  await browser?.close();
  await db?.end();
});

const makeAdministrator = (personId) =>
  db.query("INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')", [
    randomUUID(),
    accountOf(personId),
  ]);

const login = (page) => section(page, "Tunnus");
const roles = (page) => section(page, "Liiton roolit");
const press = (scope, name) => scope.getByRole("button", { name, exact: true }).click();
const dialogOf = (page, name) => page.getByRole("alertdialog", { name });
const told = (page, text) => page.getByRole("status").getByText(text).waitFor();
/** The focus is on the button that follows from the action, not lost with the dialog. */
const focused = (page, name) =>
  page.waitForFunction(
    (text) =>
      [document.activeElement?.getAttribute("aria-label"), document.activeElement?.textContent]
        .filter(Boolean)
        .includes(text),
    name,
  );
/** What a screen reader says after the control's name. */
const descriptionOf = (locator) =>
  locator.evaluate((element) =>
    (element.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((part) => document.getElementById(part)?.textContent ?? "")
      .join(" "),
  );

async function act(page, scope, button, title, confirm) {
  await press(scope, button);
  const dialog = dialogOf(page, title);
  await dialog.waitFor();
  await press(dialog, confirm);
  await dialog.waitFor({ state: "hidden" });
}

describe("AC-ADM-008 — A role works from the next request", () => {
  it("AC-ADM-008: Jari may create a competition while he has the role Commission", async () => {
    await signedInAs(browser, "Jari Mäkelä", web, async (_, jari) => {
      // An empty body is refused only after the rights, so no competition is made: creating one
      // would itself give Jari a right to create more (BR-CMP-006).
      const tryToCreate = async () => {
        const { status } = await jari.api("competitions", {
          method: "POST",
          body: {},
          headers: { "idempotency-key": randomUUID() },
        });
        return status;
      };
      assert.equal(await tryToCreate(), 403);
      await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
        await forgetOpenings(db, JARI);
        await openPerson(page, JARI, "Jari Mäkelä");
        await press(roles(page), "Myönnä rooli: Komissio");
        const dialog = dialogOf(page, "Myönnetäänkö rooli Komissio?");
        await dialog.getByText("Luo kaikentasoisia kilpailuja").waitFor();
        await dialog.getByText("jari.makela@example.com").waitFor();
        await assertAccessible(page);
        await press(dialog, "Myönnä rooli");
        await told(page, "Rooli myönnettiin: Komissio");
        await focused(page, "Poista rooli: Komissio");
        await roles(page).getByText("Myönnetty 22.11.2026").waitFor();
        await assertFineAt(page);
        assert.equal(await tryToCreate(), 422);

        await historyOf(page).getByText("Rooli myönnetty").first().waitFor();
        const [newest] = await historyTexts(page);
        assert.match(newest.join("|"), /Kaisa Nieminen\|Rooli myönnetty\|–\|Komissio/);

        await act(
          page,
          roles(page),
          "Poista rooli: Komissio",
          "Poistetaanko rooli Komissio?",
          "Poista rooli",
        );
        await told(page, "Rooli poistettiin: Komissio");
        assert.equal(await tryToCreate(), 403);
        // The page follows the operations' answers, so the visit is still one opening.
        assert.equal(await openings(db, JARI), 1);
      });
    });
  });
});

describe("AC-ADM-009 — Roles for anyone with a login, within the age rules", () => {
  it("AC-ADM-009: Iida opens the administration, but not past the age rules", async () => {
    await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
      await openPerson(page, IIDA, "Iida Lehtinen");
      await press(roles(page), "Myönnä rooli: Pääkäyttäjä");
      const dialog = dialogOf(page, "Annetaanko täydet pääkäyttäjän oikeudet?");
      await dialog.getByRole("textbox").fill("Iida Lehtinen");
      await press(dialog, "Myönnä pääkäyttäjän oikeudet");
      await told(page, "Rooli myönnettiin: Pääkäyttäjä");

      await openPerson(page, EETU, "Eetu Lehtinen");
      await login(page).getByText("Liiton rooleja voi antaa vain henkilölle").waitFor();
      assert.equal(await roles(page).count(), 0);
      assert.equal(await login(page).getByRole("button").count(), 1);
      assert.equal(
        await login(page)
          .getByRole("button", { name: "Kutsu omiin tunnuksiin", exact: true })
          .count(),
        1,
      );
      await assertFineAt(page);
    });
    await signedInAs(browser, "Iida Lehtinen", web, async (page, { api }) => {
      await page.getByRole("banner").getByRole("link", { name: "Ylläpito" }).click();
      await page.getByRole("heading", { level: 1, name: "Käyttäjät" }).waitFor();
      await openPerson(page, IIDA, "Iida Lehtinen");
      await press(page, "Muokkaa");
      await page.getByRole("textbox", { name: "Puhelin" }).waitFor();
      assert.equal(await page.getByRole("textbox", { name: /^Syntymäaika/ }).count(), 0);

      const { data: person } = await api(`persons/${IIDA}`);
      const change = await api(`persons/${IIDA}`, {
        method: "PATCH",
        body: { dateOfBirth: "2000-08-02" },
        version: person.version,
      });
      assert.equal(change.status, 403);
      const guardian = async () => {
        const { data } = await api(`persons/${IIDA}/delegations`);
        return data.delegates.find(({ type }) => type === "guardian");
      };
      const link = await guardian();
      const removal = await api(`delegations/${link.id}/revoke`, {
        method: "POST",
        version: link.version,
      });
      assert.equal(removal.status, 403);
      assert.deepEqual(await guardian(), link);
      assert.equal((await api(`persons/${IIDA}`)).data.dateOfBirth, "2012-08-02");
    });
  });
});

describe("AC-ADM-010 — Administrators can't shut themselves out", () => {
  it("AC-ADM-010: Kaisa's own actions are off and say why, and Leena's works", async () => {
    await makeAdministrator(LEENA);
    await signedInAs(browser, "Kaisa Nieminen", web, async (page, { api }) => {
      await openPerson(page, KAISA, "Kaisa Nieminen");
      const locked = [
        [login(page), "Poista tunnus käytöstä", /omaa tunnustasi. Pyydä toista pääkäyttäjää/],
        [login(page), "Estä tunnus", /omaa tunnustasi. Pyydä toista pääkäyttäjää/],
        [roles(page), "Poista rooli: Pääkäyttäjä", /omaa pääkäyttäjän rooliasi/],
      ];
      for (const [scope, name, reason] of locked) {
        const button = scope.getByRole("button", { name, exact: true });
        assert.ok(await button.isDisabled(), name);
        assert.match(await descriptionOf(button), reason);
      }
      await assertFineAt(page);
      const own = `accounts/${accountOf(KAISA)}`;
      for (const [path, code, body] of [
        [`${own}/federation-roles/administrator/remove`, "own_administrator_role"],
        [`${own}/deactivate`, "own_account"],
        [`${own}/blacklist`, "own_account", { reason: REASON }],
      ]) {
        const { status, data } = await api(path, { method: "POST", ...(body && { body }) });
        assert.deepEqual([status, data.code], [409, code]);
      }

      await openPerson(page, JARI, "Jari Mäkelä");
      await signedInAs(browser, "Leena Virtanen", web, async (leenas) => {
        await openPerson(leenas, KAISA, "Kaisa Nieminen");
        await act(
          leenas,
          roles(leenas),
          "Poista rooli: Pääkäyttäjä",
          "Poistetaanko rooli Pääkäyttäjä?",
          "Poista rooli",
        );
        await told(leenas, "Rooli poistettiin: Pääkäyttäjä");
      });
      // Kaisa's open page ends at her next action.
      await press(roles(page), "Myönnä rooli: Komissio");
      await press(dialogOf(page, "Myönnetäänkö rooli Komissio?"), "Myönnä rooli");
      await page.getByRole("heading", { level: 1, name: "Sivua ei löytynyt" }).waitFor();
    });
  });

  it("BR-ADM-009, BR-ADM-010: says why the API refused, and what was done stays undone", async () => {
    await signedInAs(browser, "Kaisa Nieminen", phone, async (page) => {
      await openPerson(page, JARI, "Jari Mäkelä");
      // Somebody else shuts the account out while the page is open.
      await db.query(
        "UPDATE accounts SET status = 'deactivated', deactivated_at = now() WHERE id = $1",
        [accountOf(JARI)],
      );
      await press(roles(page), "Myönnä rooli: Komissio");
      const dialog = dialogOf(page, "Myönnetäänkö rooli Komissio?");
      await press(dialog, "Myönnä rooli");
      await dialog.getByText("Joku on poistanut tunnuksen käytöstä").waitFor();
      await assertAccessible(page);
      await press(dialog, "Lataa uudet tiedot");
      await dialog.waitFor({ state: "hidden" });
      await login(page).getByText("Poissa käytöstä").waitFor();
      // The button is now disabled, so the focus is on the notice that says why.
      await page.waitForFunction(() =>
        document.activeElement?.textContent?.startsWith("Tunnus ei ole käytössä"),
      );
      const grant = roles(page).getByRole("button", { name: "Myönnä rooli: Komissio" });
      assert.ok(await grant.isDisabled());
      assert.match(await descriptionOf(grant), /eikä uusia voi myöntää/);
      // The sticky tabs can cover part of another control at this scroll position.
      // Check the page layout at its start after verifying where the dialog returned focus.
      await page.evaluate(() => window.scrollTo(0, 0));
      await assertFineAt(page);

      // Only two Administrators acting on each other at once get this one (AC-ADM-011).
      await makeAdministrator(LEENA);
      await openPerson(page, LEENA, "Leena Virtanen");
      await page.route("**/federation-roles/administrator/remove", (route) =>
        route.fulfill({ status: 409, json: { status: 409, code: "last_administrator" } }),
      );
      await press(roles(page), "Poista rooli: Pääkäyttäjä");
      const removal = dialogOf(page, "Poistetaanko rooli Pääkäyttäjä?");
      await press(removal, "Poista rooli");
      await removal.getByText("vähintään yksi pääkäyttäjä").waitFor();
      await press(removal, "Peruuta");
      await focused(page, "Poista rooli: Pääkäyttäjä");
    });
  });
});

describe("AC-ADM-012 — Deactivating and reactivating", () => {
  it("AC-ADM-012: Antti is signed out at once, and has his role when he is back", async () => {
    await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
      await openPerson(page, ANTTI, "Antti Salo");
      await signedInAs(browser, "Antti Salo", web, async (_, antti) => {
        assert.equal((await antti.api("me")).status, 200);
        await act(
          page,
          login(page),
          "Poista tunnus käytöstä",
          "Poistetaanko tunnus käytöstä?",
          "Poista käytöstä",
        );
        await told(page, "Tunnus poistettiin käytöstä");
        await focused(page, "Ota tunnus käyttöön");
        assert.equal((await antti.api("me")).status, 401);
      });
      // The role stays and can be removed, but no other can be given.
      assert.ok(
        await roles(page).getByRole("button", { name: "Poista rooli: Komissio" }).isEnabled(),
      );
      assert.ok(
        await roles(page)
          .getByRole("button", { name: "Myönnä rooli: Kilpailujen perustaja" })
          .isDisabled(),
      );
      await assertFineAt(page);

      await press(login(page), "Ota tunnus käyttöön");
      const dialog = dialogOf(page, "Otetaanko tunnus käyttöön?");
      await dialog.getByText("Liiton roolit: Komissio.").waitFor();
      await assertAccessible(page);
      await press(dialog, "Ota käyttöön");
      await told(page, "Tunnus otettiin käyttöön");
      await historyOf(page).getByText("Tunnus otettu käyttöön").first().waitFor();
      const [first, second] = await historyTexts(page);
      assert.match(first.join("|"), /Tunnus otettu käyttöön\|Poissa käytöstä\|Käytössä/);
      assert.match(second.join("|"), /Tunnus poistettu käytöstä\|Käytössä\|Poissa käytöstä/);
    });
    await signedInAs(browser, "Antti Salo", web, async (_, { api }) => {
      assert.ok((await api("me")).data.roles.includes("commission"));
    });
  });
});

describe("AC-ADM-013 — Blacklisting needs a reason", () => {
  it("AC-ADM-013: the reason is on the page only, and Jari isn't told it", async () => {
    await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
      await openPerson(page, JARI, "Jari Mäkelä");
      const sent = [];
      page.on("request", (request) => sent.push(request));
      const blacklistings = () => sent.filter((request) => request.url().endsWith("/blacklist"));
      await press(login(page), "Estä tunnus");
      const dialog = dialogOf(page, "Estetäänkö tunnus?");
      await dialog.getByText("Uutta tunnusta ei voi luoda osoitteella jari.makela@").waitFor();
      const field = dialog.getByRole("textbox", { name: /Eston syy/ });
      await press(dialog, "Estä tunnus");
      await dialog.getByText("Kirjoita eston syy.").waitFor();
      assert.ok(await field.evaluate((element) => element === document.activeElement));
      await assertAccessible(page);
      await field.fill("a".repeat(1001));
      await press(dialog, "Estä tunnus");
      await dialog.getByText("Syy on liian pitkä.").waitFor();
      assert.equal(blacklistings().length, 0);

      await field.fill(` ${REASON} `);
      await press(dialog, "Estä tunnus");
      await told(page, "Tunnus estettiin");
      await focused(page, "Poista esto");
      await login(page).getByText(REASON, { exact: true }).waitFor();
      await historyOf(page).getByText(`Tunnus estetty. Syy: ${REASON}`).first().waitFor();
      assert.equal(blacklistings().length, 1);
      await assertFineAt(page);
      for (const address of [page.url(), ...sent.map((request) => request.url())]) {
        assert.doesNotMatch(decodeURIComponent(address), /Keksitty/, address);
      }
      const stored = await page.evaluate(() =>
        JSON.stringify([history.state, { ...localStorage }, { ...sessionStorage }]),
      );
      assert.doesNotMatch(stored, /Keksitty/);

      const visitor = await browser.newPage();
      try {
        const answers = [];
        visitor.on("response", (response) => {
          if (response.url().endsWith("/auth/local/email")) answers.push(response.text());
        });
        await visitor.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
        await visitor
          .getByRole("textbox", { name: "Sähköpostiosoite" })
          .fill("jari.makela@example.com");
        await press(visitor, "Jatka");
        await visitor.getByText("Tällä tunnuksella ei voi kirjautua.").waitFor();
        assert.equal(answers.length, 1);
        for (const text of [...(await Promise.all(answers)), await visitor.innerText("body")]) {
          assert.doesNotMatch(text, /Keksitty/);
        }
      } finally {
        await visitor.close();
      }

      await press(login(page), "Poista esto");
      const unblock = dialogOf(page, "Poistetaanko esto?");
      await unblock.getByText(`Eston syy: ${REASON}`).waitFor();
      await press(unblock, "Poista esto");
      await told(page, "Esto poistettiin");
      assert.equal(await login(page).getByText(REASON).count(), 0);
    });
  });
});

describe("AC-ADM-016 — Extra care with the strongest actions", () => {
  it("AC-ADM-016: Administrator is given only after typing Heidi's name", async () => {
    await signedInAs(browser, "Kaisa Nieminen", phone, async (page) => {
      await openPerson(page, HEIDI, "Heidi Laine");
      await press(roles(page), "Myönnä rooli: Pääkäyttäjä");
      const dialog = dialogOf(page, "Annetaanko täydet pääkäyttäjän oikeudet?");
      await dialog.getByText("Pääkäyttäjä pääsee kaikkeen Judokisassa.").waitFor();
      const confirm = dialog.getByRole("button", { name: "Myönnä pääkäyttäjän oikeudet" });
      for (const typed of ["", "Heidi", "Sanna Lehtinen"]) {
        await dialog.getByRole("textbox").fill(typed);
        assert.ok(await confirm.isDisabled(), typed);
      }
      await dialog.getByRole("textbox").fill("Heidi Laine");
      await assertAccessible(page);
      await confirm.click();
      await told(page, "Rooli myönnettiin: Pääkäyttäjä");
    });
  });

  it("AC-ADM-016: warns that nobody could sign in for Eetu, and lets her go on", async () => {
    await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
      await openPerson(page, SANNA, "Sanna Lehtinen");
      for (const [button, title] of [
        ["Estä tunnus", "Estetäänkö tunnus?"],
        ["Poista tunnus käytöstä", "Poistetaanko tunnus käytöstä?"],
      ]) {
        await press(login(page), button);
        const dialog = dialogOf(page, title);
        await dialog.getByText("Eetu Lehtinen jää ilman huoltajaa, joka voi kirjautua").waitFor();
        assert.doesNotMatch(await dialog.innerText(), /Iida/);
        await assertAccessible(page);
        if (button === "Estä tunnus") {
          await press(dialog, "Peruuta");
          await focused(page, button);
        } else {
          await press(dialog, "Poista käytöstä");
        }
      }
      await told(page, "Tunnus poistettiin käytöstä");
    });
  });
});

describe("F10 — Users and roles", () => {
  it("F10: finds Jari, corrects his phone, gives a role, shuts him out and lets him back", async () => {
    await forgetOpenings(db, JARI);
    await signedInAs(browser, "Kaisa Nieminen", web, async (page) => {
      await page.getByRole("banner").getByRole("link", { name: "Ylläpito" }).click();
      await page.getByRole("searchbox", { name: "Nimi tai sähköposti" }).fill("jari mäkelä");
      await page.getByRole("main").getByRole("button", { name: "Hae" }).click();
      await page.getByRole("table").getByRole("link", { name: "Jari Mäkelä" }).click();
      await page.getByRole("heading", { level: 1, name: "Jari Mäkelä" }).waitFor();

      await press(page, "Muokkaa");
      await page.getByRole("textbox", { name: "Puhelin" }).fill("040 000 0088");
      await press(page, "Tallenna");
      await told(page, "Tiedot tallennettiin");

      await act(
        page,
        roles(page),
        "Myönnä rooli: Kilpailujen perustaja",
        "Myönnetäänkö rooli Kilpailujen perustaja?",
        "Myönnä rooli",
      );
      await act(
        page,
        login(page),
        "Poista tunnus käytöstä",
        "Poistetaanko tunnus käytöstä?",
        "Poista käytöstä",
      );
      await act(
        page,
        login(page),
        "Ota tunnus käyttöön",
        "Otetaanko tunnus käyttöön?",
        "Ota käyttöön",
      );
      await historyOf(page).getByText("Tunnus otettu käyttöön").first().waitFor();
      const newest = (await historyTexts(page)).slice(0, 5).map((row) => row[2]);
      assert.deepEqual(newest, [
        "Tunnus otettu käyttöön",
        "Tunnus poistettu käytöstä",
        "Rooli myönnetty",
        "Puhelin",
        "Avasi henkilön tiedot",
      ]);

      await page
        .getByRole("navigation", { name: "Ylläpidon sivut" })
        .getByRole("link", { name: "Käyttäjät" })
        .click();
      await page.getByLabel("Rooli", { exact: true }).selectOption("competition_organizer");
      await page.getByRole("searchbox", { name: "Nimi tai sähköposti" }).fill("");
      await page.getByRole("main").getByRole("button", { name: "Hae" }).click();
      await page
        .getByRole("table")
        .getByRole("row", { name: /Jari Mäkelä.*Kilpailujen perustaja/ })
        .waitFor();
    });
  });
});
