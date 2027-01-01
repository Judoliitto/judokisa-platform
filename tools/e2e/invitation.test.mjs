// Own-login invitations (features/identity-accounts.md §5, AC-ID-007 to AC-ID-009) in a real browser
// against the running local stack started with the sample data's "today" (README.md). The link is
// read from Mailpit. Whoever holds its token gets a child's account, so these tests also check
// where the token goes. Eetu Lehtinen's account and invitations are removed afterwards.
/* global fetch, AbortSignal, document, window, localStorage, sessionStorage -- Node.js 24 globals; the rest in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { addElsa, ELSA, removeElsa } from "./added-child.mjs";

const env = localEnv();
const origin = `http://localhost:${String(port(env, "JUDOKISA_WEB_PORT"))}`;
const { DATABASE_URL, JUDOKISA_MAILPIT_URL: mailpit } = derivedUrls(env);
const EMAIL = "eetu.lehtinen@example.com";
const NAMES = /Eetu|Sanna|Lehtinen/;

let browser;
let db;
let eetu;

async function removeEetusLogin() {
  const { rows } = await db.query(
    "SELECT id FROM persons WHERE first_name = 'Eetu' AND last_name = 'Lehtinen' AND date_of_birth = '2017-03-14'",
  );
  const eetu = rows[0]?.id;
  assert.ok(eetu);
  await db.query(
    "DELETE FROM action_tokens WHERE id IN (SELECT token_id FROM claim_invitations WHERE person_id = $1)",
    [eetu],
  );
  await db.query("DELETE FROM claim_invitations WHERE person_id = $1", [eetu]);
  await db.query(
    "DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE person_id = $1)",
    [eetu],
  );
  await db.query("DELETE FROM accounts WHERE person_id = $1", [eetu]);
  await db.query("DELETE FROM local_identities WHERE email = $1", [EMAIL]);
  return eetu;
}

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
  db = createPool({ DATABASE_URL }, 1);
  eetu = await removeEetusLogin();
  // The development server bundles dependencies on first use and may then reload the page.
  await inBrowser(async (page) => {
    for (const path of ["/kirjaudu", "/kutsu", "/omat/henkilot", "/omat"]) {
      await page.goto(origin + path, { waitUntil: "networkidle" });
    }
  });
});

after(async () => {
  await browser?.close();
  if (!db) return;
  await removeEetusLogin();
  await db.end();
});

async function inBrowser(run) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  context.setDefaultTimeout(30_000);
  try {
    await run(await context.newPage(), context);
  } finally {
    await context.close();
  }
}

const open = (page, path) => page.goto(origin + path, { waitUntil: "networkidle" });
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { level: 1, name, exact: true });

async function signInAs(page, persona) {
  await open(page, "/kirjaudu");
  await page.getByRole("button", { name: persona }).click();
  await page.waitForURL(origin + "/omat");
}

/** The ids of the messages to the address so far. */
async function messages(to) {
  const response = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
  return (await response.json()).messages ?? [];
}

/** Does `act`, then returns the token of the link in the message it makes to this site. */
async function newToken(act, to = EMAIL) {
  const seen = new Set((await messages(to)).map((message) => message.ID));
  await act();
  const link = new RegExp(`${origin}/kutsu#([A-Za-z0-9_-]+)`);
  for (let attempt = 0; attempt < 60; attempt++) {
    for (const { ID } of await messages(to)) {
      if (seen.has(ID)) continue;
      const message = await (await fetch(`${mailpit}/api/v1/message/${ID}`)).json();
      const found = link.exec(message.Text);
      if (found) return found[1];
    }
    await sleep(500);
  }
  return assert.fail("No invitation message arrived in Mailpit");
}

const eetusCard = (page) => page.getByRole("article", { name: "Eetu Lehtinen" });

/** Sanna makes an invitation on My people; returns the link's token. */
async function invite(page) {
  await open(page, "/omat/henkilot");
  return newToken(async () => {
    const card = eetusCard(page);
    const opener = card.getByRole("button", { name: /^(Kutsu omiin tunnuksiin|Uusi kutsu)/ });
    // A new invitation in place of an earlier one goes to the same address, without the form.
    const asksAddress = !(await opener.innerText()).startsWith("Uusi kutsu");
    await opener.click();
    if (asksAddress) {
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Kutsuttavan sähköpostiosoite").fill(EMAIL);
      await button(dialog, "Tee kutsu").click();
    }
    await card.getByText("Kutsu odottaa").waitFor();
  });
}

/** Everything the page asked for, to check where the token went. */
function watch(context) {
  const requests = [];
  context.on("request", (request) => requests.push(request));
  return requests;
}

async function assertKept(page, requests, token) {
  assert.equal(await page.evaluate(() => window.location.hash), "");
  assert.ok(!page.url().includes(token));
  const stored = await page.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      window.history.state,
      document.cookie,
    ]),
  );
  assert.ok(!stored.includes(token), "the token is in browser storage or history state");
  for (const request of requests) {
    assert.ok(!request.url().includes(token), "the token is in an address");
    assert.ok(
      !JSON.stringify(await request.allHeaders()).includes(token),
      "the token is in a header",
    );
    if (request.postData()?.includes(token)) {
      assert.match(
        new URL(request.url()).pathname,
        /^\/api\/v1\/(claim-invitations\/preview|accounts)$/,
      );
    }
  }
}

describe("AC-ID-007 — Guardian invites a child to their own login", () => {
  let token;
  let first;

  it("AC-ID-008: an address with a login is refused, and the invitation can be renewed and cancelled", async () => {
    await inBrowser(async (page) => {
      await signInAs(page, "Sanna Lehtinen");
      await open(page, "/omat/henkilot");
      const card = eetusCard(page);
      await button(card, "Kutsu omiin tunnuksiin: Eetu Lehtinen").click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Kutsuttavan sähköpostiosoite").fill("sanna.lehtinen@example.com");
      await button(dialog, "Tee kutsu").click();
      await dialog.getByText("Tällä osoitteella on jo tunnus.").waitFor();
      await button(dialog, "Peruuta").click();
      first = await invite(page);
      await card.getByText("Kutsu on voimassa 6.12.2026 asti.").waitFor();
      await newToken(async () => {
        await button(card, "Uusi kutsu: Eetu Lehtinen").click();
        await card.getByText("Uusi kutsu on tehty. Aiempi linkki ei enää toimi.").waitFor();
      }).then((next) => {
        token = next;
      });
      assert.notEqual(token, first);
      await button(card, "Peru kutsu: Eetu Lehtinen").click();
      await button(page.getByRole("alertdialog"), "Peru kutsu").click();
      await card.getByText("Kutsu on peruttu. Linkki ei enää toimi.").waitFor();
      await button(card, "Kutsu omiin tunnuksiin: Eetu Lehtinen")
        .and(page.locator(":focus"))
        .waitFor();
    });
  });

  it("shows no names for a cancelled, replaced or unknown link, or without one", async () => {
    for (const [link, title] of [
      [token, "Kutsu on peruttu"],
      [first, "Kutsu on peruttu"],
      ["tuntematon", "Kutsu ei toimi"],
      [null, "Avaa kutsun linkki uudelleen"],
    ]) {
      await inBrowser(async (page, context) => {
        const requests = watch(context);
        await open(page, link === null ? "/kutsu" : `/kutsu#${link}`);
        await heading(page, title).waitFor();
        assert.doesNotMatch(await page.locator("body").innerText(), NAMES);
        if (link !== null) {
          // The navigation request itself never has the part after the #.
          await assertKept(page, requests, link);
        }
      });
    }
  });

  it("tells a signed-in user to sign out first and ties nothing to that session", async () => {
    await inBrowser(async (page, context) => {
      await signInAs(page, "Sanna Lehtinen");
      token = await invite(page);
      const requests = watch(context);
      // Another page first, so that the link is a fresh page load in the signed-in browser.
      await page.goto("about:blank");
      await open(page, `/kutsu#${token}`);
      await heading(page, "Kirjaudu ensin ulos").waitFor();
      assert.equal(await page.getByLabel("Sähköpostiosoite").count(), 0);
      assert.ok(!requests.some((request) => /claim-invitations|\/accounts/.test(request.url())));
      await assertKept(page, requests, token);
      const { rows } = await db.query("SELECT id FROM accounts WHERE person_id = $1", [eetu]);
      assert.equal(rows.length, 0);
      // The page keeps the token over its own sign-out.
      await page.getByRole("main").getByRole("button", { name: "Kirjaudu ulos" }).click();
      await page.getByText("Sanna kutsui sinut Judokisaan, Eetu.").waitFor();
      await assertKept(page, requests, token);
    });
  });

  it("makes the child's account with an unused address, once", async () => {
    await inBrowser(async (page, context) => {
      const requests = watch(context);
      const response = await page.goto(`${origin}/kutsu#${token}`, { waitUntil: "networkidle" });
      assert.equal(response.headers()["referrer-policy"], "no-referrer");
      assert.equal(response.headers()["x-robots-tag"], "noindex");
      assert.doesNotMatch(await response.text(), NAMES);
      await page.getByText("Sanna kutsui sinut Judokisaan, Eetu.").waitFor();
      assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex");
      assert.equal(
        await page.locator('meta[name="referrer"]').getAttribute("content"),
        "no-referrer",
      );
      await assertKept(page, requests, token);

      const email = page.getByLabel("Sähköpostiosoite");
      await email.fill("sanna.lehtinen@example.com");
      await button(page, "Jatka sähköpostilla").click();
      await page.getByText("Tällä osoitteella on jo tunnus.").waitFor();
      // The session that the address's login got was ended at once.
      const refresh = await page.evaluate(
        async () => (await fetch("/api/v1/auth/refresh", { method: "POST" })).status,
      );
      assert.equal(refresh, 401);

      await email.fill(EMAIL);
      await button(page, "Jatka sähköpostilla").click();
      await page.waitForURL(`${origin}/omat`);
      await page
        .getByRole("banner")
        .getByText("Eetu Lehtinen")
        .first()
        .waitFor({ state: "attached" });
      await assertKept(page, requests, token);
      // Neither does "back" bring the token back.
      await page.goBack({ waitUntil: "networkidle" });
      assert.ok(!page.url().includes(token));
      const { rows } = await db.query("SELECT id FROM accounts WHERE person_id = $1", [eetu]);
      assert.equal(rows.length, 1);
    });
    await inBrowser(async (page) => {
      await open(page, `/kutsu#${token}`);
      await heading(page, "Kutsu on jo käytetty").waitFor();
      assert.doesNotMatch(await page.locator("body").innerText(), NAMES);
    });
  });

  it("AC-ID-009: says that an overdue invitation has expired", async () => {
    await removeEetusLogin();
    let overdue;
    await inBrowser(async (page) => {
      await signInAs(page, "Sanna Lehtinen");
      overdue = await invite(page);
    });
    await db.query(
      "UPDATE action_tokens SET expires_at = '2026-11-21 00:00:00+00' WHERE id IN (SELECT token_id FROM claim_invitations WHERE person_id = $1)",
      [eetu],
    );
    await inBrowser(async (page) => {
      await open(page, `/kutsu#${overdue}`);
      await heading(page, "Kutsu on vanhentunut").waitFor();
      assert.doesNotMatch(await page.locator("body").innerText(), NAMES);
      const { rows } = await db.query("SELECT id FROM accounts WHERE person_id = $1", [eetu]);
      assert.equal(rows.length, 0);
    });
  });
});

// The whole way of a child added just now, to an address that only this run uses, so that nothing
// of an earlier run can be taken for this one's message.
describe("AC-ID-007 — A new child gets their own login", () => {
  const address = `elsa.lehtinen+${String(Date.now())}@example.com`;

  before(() => removeElsa(db));
  after(() => removeElsa(db));

  it("AC-ID-007: Sanna adds Elsa and invites her, and the link works once", async () => {
    let token;
    await inBrowser(async (page) => {
      await signInAs(page, "Sanna Lehtinen");
      await open(page, "/omat/henkilot/lisaa");
      await addElsa(page);
      const card = page.getByRole("article", { name: ELSA.name });
      await card.getByText("Ei omaa tunnusta.").waitFor();
      token = await newToken(async () => {
        await button(card, `Kutsu omiin tunnuksiin: ${ELSA.name}`).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Kutsuttavan sähköpostiosoite").fill(address);
        await button(dialog, "Tee kutsu").click();
        await card.getByText("Kutsu odottaa").waitFor();
      }, address);
    });
    await inBrowser(async (page) => {
      await open(page, `/kutsu#${token}`);
      await page.getByText(`Sanna kutsui sinut Judokisaan, ${ELSA.firstName}.`).waitFor();
      await page.getByLabel("Sähköpostiosoite").fill(address);
      await button(page, "Jatka sähköpostilla").click();
      await page.waitForURL(`${origin}/omat`);
      await page.getByRole("banner").getByText(ELSA.name).first().waitFor({ state: "attached" });
    });
    await inBrowser(async (page) => {
      await open(page, `/kutsu#${token}`);
      await heading(page, "Kutsu on jo käytetty").waitFor();
      assert.equal(await page.getByLabel("Sähköpostiosoite").count(), 0);
      assert.doesNotMatch(await page.locator("body").innerText(), /Elsa|Sanna|Lehtinen/);
    });
  });
});
