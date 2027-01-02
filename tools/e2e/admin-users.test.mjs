// AC-ADM-001 to AC-ADM-003, AC-ADM-017 and AC-ADM-031 (features/admin.md §7) on screen, against the running
// local stack started with the sample data's "today" (README.md). Only reads.
/* global window, document, fetch, AbortSignal, localStorage, sessionStorage, history */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { layoutProblems } from "./checks.mjs";
import { choosePersona } from "./sign-in.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const axePath = createRequire(import.meta.url).resolve("axe-core");
const phone = { width: 390, height: 844 };
const web = { width: 1440, height: 900 };
let browser;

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
  // The development server bundles dependencies on first use and may then reload the page.
  const page = await browser.newPage();
  for (const path of ["/kirjaudu", "/omat", "/yllapito"]) {
    await page.goto(origin + path, { waitUntil: "networkidle" });
  }
  await page.close();
});

after(async () => {
  await browser?.close();
});

/** A page signed in as the persona. `searches` collects the bodies of the searches sent. */
async function signedInAs(persona, viewport, run) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    const searches = [];
    const addresses = [];
    page.on("request", (request) => {
      addresses.push(request.url());
      if (request.url().endsWith("/api/v1/users/search")) searches.push(request.postDataJSON());
    });
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await choosePersona(page, persona);
    await page.waitForURL(origin + "/omat");
    await run(page, { searches, addresses });
  } finally {
    await context.close();
  }
}

async function openUsers(page) {
  await page.goto(origin + "/yllapito", { waitUntil: "networkidle" });
  await page.getByRole("heading", { level: 1, name: "Käyttäjät" }).waitFor();
}

const main = (page) => page.getByRole("main");
const query = (page) => page.getByRole("searchbox", { name: "Nimi tai sähköposti" });
const submit = (page) => main(page).getByRole("button", { name: "Hae" }).click();

/** Fills the form in and searches; answers with the search's own answer. */
async function search(page, { q = "", account = "", role = "" }) {
  await query(page).fill(q);
  await page.getByLabel("Tunnus", { exact: true }).selectOption(account);
  await page.getByLabel("Rooli", { exact: true }).selectOption(role);
  const [response] = await Promise.all([
    page.waitForResponse((answer) => answer.url().endsWith("/api/v1/users/search")),
    submit(page),
  ]);
  return response.json();
}

const table = (page) => page.getByRole("table", { name: "Hakutulokset" });
const names = (page) => table(page).getByRole("rowheader").allTextContents();
const row = (page, name) => table(page).getByRole("row", { name: new RegExp(name) });

async function axeViolations(page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
    });
    return result.violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.target.join(" ")}`);
  });
}

async function assertFineAt(page) {
  assert.deepEqual(await axeViolations(page), []);
  assert.deepEqual(await layoutProblems(page), []);
}

describe("AC-ADM-001 — Finding people with and without a login", () => {
  it("AC-ADM-001: finds the Lehtinens by name, with birth years only, and Sanna by email", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page, { addresses }) => {
      await openUsers(page);
      const found = await search(page, { q: "lehtinen" });
      await table(page).waitFor();
      for (const name of ["Sanna Lehtinen", "Iida Lehtinen", "Eetu Lehtinen"]) {
        assert.ok((await names(page)).includes(name), name);
      }
      await row(page, "Eetu Lehtinen").getByText("Ei omaa tunnusta").waitFor();
      await row(page, "Sanna Lehtinen").getByRole("cell", { name: "1985" }).waitFor();
      assert.doesNotMatch(await main(page).innerText(), /@|\d{1,2}\.\d{1,2}\.\d{4}|040/);
      for (const item of found.items) {
        assert.deepEqual(Object.keys(item).sort(), [
          "birthYear",
          "clubName",
          "federationRoles",
          "loginStatus",
          "name",
          "personId",
        ]);
      }
      await assertFineAt(page);

      await search(page, { q: "sanna.lehtinen@example.com" });
      await page.getByText("1 henkilö", { exact: true }).last().waitFor();
      assert.deepEqual(await names(page), ["Sanna Lehtinen"]);

      // The search text is in no address, history state or storage.
      for (const address of [page.url(), ...addresses]) {
        assert.doesNotMatch(decodeURIComponent(address), /lehtinen/i, address);
      }
      const kept = await page.evaluate(() =>
        JSON.stringify([history.state, { ...localStorage }, { ...sessionStorage }]),
      );
      assert.doesNotMatch(kept, /lehtinen/i);
    });
  });

  it("AC-ADM-001: shows the results as a list on a phone, and again after coming back", async () => {
    await signedInAs("Kaisa Nieminen", phone, async (page) => {
      await openUsers(page);
      await search(page, { q: "lehtinen" });
      const list = page.getByRole("list", { name: "Hakutulokset" });
      await list.getByText("Ei omaa tunnusta").waitFor();
      await assertFineAt(page);

      const link = list.getByRole("link", { name: "Eetu Lehtinen" });
      assert.match(await link.getAttribute("href"), /^\/yllapito\/henkilot\/[\w-]+$/);
      await link.click();
      await page.getByRole("heading", { level: 1, name: "Eetu Lehtinen" }).waitFor();
      await page.goBack();
      await list.getByRole("link", { name: "Eetu Lehtinen" }).waitFor();
      assert.equal(await query(page).inputValue(), "lehtinen");
    });
  });

  it("AC-ADM-001: adds the next page under the first and moves the focus to it", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      await openUsers(page);
      await search(page, { q: "an" });
      await page.getByText("Näytetään 50 ensimmäistä henkilöä").last().waitFor();
      const first = await names(page);
      assert.equal(first.length, 50);
      await page.getByRole("button", { name: "Näytä lisää" }).click();
      await table(page).getByRole("rowheader").nth(50).waitFor();
      const all = await names(page);
      assert.deepEqual(all.slice(0, 50), first);
      await page.waitForFunction((name) => document.activeElement?.textContent === name, all[50]);
    });
  });

  it("AC-ADM-001: says when nothing is found and when the search fails", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      await openUsers(page);
      await search(page, { q: "virtaanen" });
      await main(page).getByRole("paragraph").getByText("Henkilöitä ei löytynyt.").last().waitFor();
      await assertFineAt(page);
      await page.getByRole("button", { name: "Tyhjennä haku" }).click();
      assert.equal(await query(page).inputValue(), "");

      await page.route("**/api/v1/users/search", (route) => route.abort());
      await query(page).fill("lehtinen");
      await submit(page);
      await page.getByRole("alert").getByText("Haku ei onnistunut.").waitFor();
      await assertFineAt(page);
      await page.unroute("**/api/v1/users/search");
      await page.getByRole("button", { name: "Yritä uudelleen" }).click();
      await table(page).waitFor();
    });
  });
});

describe("AC-ADM-002 — The register is not listed by default", () => {
  it("AC-ADM-002: searches nothing without a text or a filter that narrows", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page, { searches }) => {
      await openUsers(page);
      await page.getByText("Hae henkilöä nimellä tai sähköpostiosoitteella.").waitFor();
      await assertFineAt(page);
      for (const account of ["", "none"]) {
        await page.getByLabel("Tunnus", { exact: true }).selectOption(account);
        await submit(page);
        await page.getByText("Kirjoita vähintään 2 merkkiä, valitse rooli").waitFor();
      }
      assert.equal(await query(page).getAttribute("aria-invalid"), "true");
      assert.ok(await query(page).evaluate((field) => field === document.activeElement));
      assert.equal(await table(page).count(), 0);
      assert.deepEqual(searches, []);
      await assertFineAt(page);
    });
  });

  it("AC-ADM-002: finds Ville Mattila with the role Tekninen ylläpitäjä and no text", async () => {
    await signedInAs("Kaisa Nieminen", web, async (page) => {
      await openUsers(page);
      await search(page, { role: "maintainer" });
      await row(page, "Ville Mattila").getByText("Tekninen ylläpitäjä").waitFor();
    });
  });
});

describe("AC-ADM-031 — The Users page explains the roles", () => {
  const ROLES = ["Pääkäyttäjä", "Komissio", "Kilpailujen perustaja", "Tekninen ylläpitäjä"];
  const explained = (page) =>
    page
      .getByRole("region", { name: "Liiton roolit" })
      .getByRole("listitem")
      .evaluateAll((items) =>
        items.map((item) => [...item.querySelectorAll("p")].map((text) => text.textContent)),
      );

  for (const viewport of [web, phone]) {
    it(`AC-ADM-031: before, during and after a search, as on a person's page, at ${viewport.width} px`, async () => {
      await signedInAs("Kaisa Nieminen", viewport, async (page) => {
        await openUsers(page);
        const roles = await explained(page);
        assert.deepEqual(
          roles.map(([name]) => name),
          ROLES,
        );
        for (const [name, text] of roles) assert.ok(text.length > 20, name);
        const filter = page.getByLabel("Rooli", { exact: true }).locator("option");
        assert.deepEqual(await filter.allTextContents(), ["Kaikki", ...ROLES]);
        await assertFineAt(page);

        await search(page, { q: "lehtinen" });
        const sanna = page.getByRole("link", { name: "Sanna Lehtinen" }).filter({ visible: true });
        await sanna.waitFor();
        assert.deepEqual(await explained(page), roles);
        const list = page.getByRole("region", { name: "Liiton roolit" });
        assert.ok((await list.boundingBox()).y > (await sanna.boundingBox()).y);
        await assertFineAt(page);

        await sanna.click();
        await page.getByRole("heading", { level: 1, name: "Sanna Lehtinen" }).waitFor();
        await page.getByRole("region", { name: "Liiton roolit" }).waitFor();
        assert.deepEqual(await explained(page), roles);
      });
    });
  }
});

describe("AC-ADM-003 — Only Administrators", () => {
  for (const persona of ["Antti Salo", "Ville Mattila"]) {
    it(`AC-ADM-003: ${persona} has no Ylläpito and finds no page there`, async () => {
      await signedInAs(persona, web, async (page, { searches }) => {
        await page.goto(origin + "/yllapito", { waitUntil: "networkidle" });
        await page.getByRole("heading", { level: 1, name: "Sivua ei löytynyt" }).waitFor();
        await page.getByRole("banner").getByRole("button", { name: persona }).waitFor();
        assert.equal(await page.getByRole("link", { name: "Ylläpito" }).count(), 0);

        await page.setViewportSize(phone);
        await page.getByRole("button", { name: "Valikko" }).click();
        await page.getByRole("dialog", { name: "Valikko" }).waitFor();
        assert.equal(await page.getByRole("link", { name: "Ylläpito" }).count(), 0);
        assert.deepEqual(searches, []);
      });
    });
  }

  it("AC-ADM-003: someone not signed in finds no page there", async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin + "/yllapito", { waitUntil: "networkidle" });
      await page.getByRole("heading", { level: 1, name: "Sivua ei löytynyt" }).waitFor();
      assert.equal(await page.getByRole("searchbox").count(), 0);
    } finally {
      await page.close();
    }
  });
});

describe("AC-ADM-017 — The administration has its own tab", () => {
  const header = (page) => page.getByRole("banner").getByRole("navigation", { name: "Päävalikko" });
  const places = (page) =>
    header(page)
      .getByRole("link")
      .evaluateAll((links) =>
        links.map((link) => [link.textContent, Math.round(link.getBoundingClientRect().x)]),
      );

  it("AC-ADM-017: Ylläpito is the last tab and the current one, and moves no other", async () => {
    const visitor = await browser.newPage({ viewport: web });
    await visitor.goto(origin, { waitUntil: "networkidle" });
    const before = await places(visitor);
    await visitor.close();

    await signedInAs("Kaisa Nieminen", web, async (page) => {
      await header(page).getByRole("link", { name: "Ylläpito" }).click();
      await page.getByRole("heading", { level: 1, name: "Käyttäjät" }).waitFor();
      const after = await places(page);
      assert.deepEqual(after.slice(0, -1), before);
      assert.match(after.at(-1)[0], /^Ylläpito/);
      const current = (name) =>
        header(page).getByRole("link", { name }).getAttribute("aria-current");
      assert.equal(await current("Ylläpito"), "page");
      assert.equal(await current("Omat"), null);
    });
  });

  it("AC-ADM-017: is a group of its own at the top of Valikko, and not in the bar", async () => {
    await signedInAs("Kaisa Nieminen", phone, async (page) => {
      await openUsers(page);
      const bar = page.locator("[data-bottom-nav]");
      assert.deepEqual(await bar.getByRole("link").allInnerTexts(), ["Kilpailut", "Haku", "Omat"]);
      assert.equal(await bar.getByRole("button", { name: /^Valikko/ }).count(), 1);
      assert.equal(await bar.locator("li").count(), 4);
      assert.equal(await bar.locator("[aria-current]").count(), 0);
      await bar.getByRole("button", { name: "Valikko" }).click();
      const menu = page.getByRole("dialog", { name: "Valikko" });
      await menu.waitFor();
      const first = menu.getByRole("list").first();
      assert.equal(await first.getByRole("link", { name: /^Ylläpito/ }).count(), 1);
      assert.equal(await first.getByRole("link").getAttribute("aria-current"), "page");
      const links = await menu.getByRole("link").allInnerTexts();
      assert.ok(
        links.findIndex((link) => link.startsWith("Ylläpito")) < links.indexOf("Omat tiedot"),
        links.join(),
      );
      assert.deepEqual(await axeViolations(page), []);
    });
  });
});
