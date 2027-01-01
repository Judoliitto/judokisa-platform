// The registration form in a real browser (features/registration.md §5; F4), signed in as a
// persona, against the running local stack started with the sample data's "today" (README.md).
// The entries made here are withdrawn at the end of each test. What the seed has no example of
// (a missing date of birth, extra fields, a failed row) is put into the API's answer on its way.
/* global fetch, AbortSignal, document -- Node.js 24 globals; document in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { addElsa, ELSA, removeElsa } from "./added-child.mjs";
import { layoutProblems, setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const talvijudo = "Tampereen Talvijudo 2026";
const pohjoinen = "Pohjoisen Judokisat 2027";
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
  await withSanna({}, async (page) => {
    await openForm(page, talvijudo);
  });
});

after(async () => {
  await browser?.close();
});

/** A page signed in as Sanna Lehtinen, a parent of Eetu and Iida. */
const withSanna = (options, run) => signedIn("Sanna Lehtinen", options, run);

/** A page of its own, signed in as the persona. */
async function signedIn(name, { width = 390, height = 844, text = 100, prepare }, run) {
  const context = await browser.newContext({ viewport: { width, height } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text !== 100) await setTextSize(page, text);
    await prepare?.(page);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("main").getByRole("button", { name }).click();
    await page.waitForURL(origin + "/omat");
    await run(page);
  } finally {
    await context.close();
  }
}

/** To the form as a user goes, by links: the session stays in the page. */
async function openForm(page, competition, ready = persons(page)) {
  await page
    .getByRole("banner")
    .getByRole("link", { name: "Suomen Judoliitto – Judokisa, etusivu" })
    .click();
  await page.getByRole("link", { name: competition }).first().click();
  await page.getByRole("main").getByRole("link", { name: "Ilmoittaudu", exact: true }).click();
  await ready.waitFor();
}

const persons = (page) => page.getByRole("group", { name: "Kenet ilmoitat?" });
const checkbox = (page, first) => page.getByRole("checkbox", { name: `${first} Lehtinen` });
const next = (page) => page.getByRole("button", { name: "Seuraava" });
const back = (page) => page.getByRole("button", { name: "Takaisin" });
const detailsHeading = (page) => page.getByRole("heading", { name: "Sarjat ja yhteystiedot" });

/** The step indicator: each step's text, a done one with "valmis", and the current one marked. */
const steps = (page) =>
  page
    .getByRole("navigation", { name: "Ilmoittautumisen vaiheet" })
    .getByRole("listitem")
    .evaluateAll((items) =>
      items.map((item) => (item.ariaCurrent === "step" ? "> " : "") + item.textContent),
    );
/** One person's card. */
const card = (page, first) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: `${first} Lehtinen` }) });
const selected = (select) => select.locator("option:checked").textContent();

/** Chooses the persons and goes to their categories. */
async function choose(page, ...names) {
  for (const name of names) await checkbox(page, name).check({ force: true });
  await next(page).click();
  await page.getByRole("heading", { name: "Sarjat ja yhteystiedot" }).waitFor();
}

const review = (page) => page.getByRole("button", { name: "Tarkista" });
async function toReview(page) {
  await review(page).click();
  await page.getByRole("heading", { name: "Tarkista ja vahvista" }).waitFor();
}

/**
 * Records what is really sent, dry runs left out, and withdraws the entries made once `run` is
 * done, so that the tests can run again and the pages keep their counts.
 */
async function sending(page, run) {
  const sent = [];
  const made = [];
  const isSend = (request) =>
    request.method() === "POST" && new URL(request.url()).pathname.endsWith("/entries");
  page.on("request", (request) => {
    if (!isSend(request) || new URL(request.url()).search) return;
    const { authorization, "idempotency-key": key } = request.headers();
    sent.push({ authorization, key, body: request.postDataJSON() });
  });
  page.on("response", (response) => {
    if (isSend(response.request()) && !new URL(response.url()).search && response.ok())
      made.push(response.json());
  });
  try {
    await run(sent);
  } finally {
    const headers = { authorization: sent.at(-1)?.authorization };
    for (const { results } of await Promise.all(made)) {
      for (const { id } of results.filter((result) => result.id)) {
        const address = `${origin}/api/v1/entries/${id}`;
        const { version, canWithdraw } = await (await fetch(address, { headers })).json();
        // The test has withdrawn it itself.
        if (!canWithdraw) continue;
        const withdrawn = await fetch(`${address}/withdraw`, {
          method: "POST",
          headers: { ...headers, "if-match": version },
        });
        assert.equal(withdrawn.status, 200, "the test's own entry is withdrawn");
      }
    }
  }
}

/**
 * CI's browser has no Finnish hyphenation, so words must also fit without it. The action bar and
 * the tab bar stick over content that scrolls under them, and the page can still be scrolled down
 * when the check starts (a step change scrolls to the top a moment after its text appears), so
 * both are laid out in their place for the check. A real overlap of content is still reported.
 */
async function fits(page) {
  await page.addStyleTag({
    content:
      "* { hyphens: manual !important } [data-action-bar], [data-tab-nav] { position: static !important }",
  });
  assert.deepEqual(await layoutProblems(page), []);
}

describe("AC-ID-017 — A guardian's new child", () => {
  let db;
  before(async () => {
    db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
    await removeElsa(db);
  });
  after(async () => {
    if (!db) return;
    await removeElsa(db);
    await db.end();
  });

  it("AC-ID-017: Sanna adds Elsa from the registration form and registers her", async () => {
    await withSanna({}, async (page) => {
      await sending(page, async (sent) => {
        await openForm(page, talvijudo);
        await page.getByRole("link", { name: "Lisää lapsi" }).click();
        await addElsa(page);
        // Back on the form, with the new child chosen already.
        await page.getByText(`${ELSA.name} lisätty`).waitFor();
        assert.ok(await checkbox(page, ELSA.firstName).isChecked());
        await next(page).click();
        await detailsHeading(page).waitFor();
        // Born 2019, she is too young for every category, so the choice is accepted as it is.
        const elsa = card(page, ELSA.firstName);
        await elsa.getByLabel("Sarja", { exact: true }).selectOption({ label: "T11 · U11 tytöt" });
        await elsa.getByLabel("Painoluokka").selectOption({ index: 1 });
        await toReview(page);
        await page
          .getByRole("checkbox", { name: `Ilmoitan silti: ${ELSA.name}` })
          .check({ force: true });
        await page.getByRole("button", { name: "Vahvista ilmoittautuminen" }).click();
        await page.getByRole("heading", { name: "1 ilmoittautuminen vahvistettu" }).waitFor();
        assert.equal(sent.length, 1);
        const { rows } = await db.query(
          `SELECT e.status FROM entries e
             JOIN entry_participants ep ON ep.entry_id = e.id
             JOIN persons p ON p.id = ep.person_id
            WHERE p.first_name = 'Elsa' AND p.last_name = 'Lehtinen'`,
        );
        assert.deepEqual(rows, [{ status: "registered" }]);
      });
    });
  });
});

describe("Cancelling Add child", () => {
  it("keeps who was chosen, and Back does not reopen the form", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, talvijudo);
      await checkbox(page, "Eetu").check({ force: true });
      await page.getByRole("link", { name: "Lisää lapsi" }).click();
      await page.getByRole("button", { name: "Peruuta" }).click();
      await persons(page).waitFor();
      assert.ok(await checkbox(page, "Eetu").isChecked());
      await page.goBack({ waitUntil: "networkidle" });
      await persons(page).waitFor();
      assert.ok(!page.url().includes("/lisaa"), page.url());
    });
  });
});

describe("AC-REG-001 — Who can be registered", () => {
  it("AC-REG-001: Sanna can choose herself, Eetu and Iida, and must choose someone", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, talvijudo);
      assert.equal(await persons(page).getByRole("checkbox").count(), 3);
      // A guardian has the three steps, this being the first.
      assert.deepEqual(await steps(page), ["> 1Kuka", "2Sarjat", "3Vahvistus"]);
      for (const name of ["Sanna", "Eetu", "Iida"]) await checkbox(page, name).waitFor();
      await next(page).click();
      await page.getByText("Valitse vähintään yksi henkilö.").waitFor();
      // A task's own bar takes the bottom bar's place (BR-UI-011).
      assert.equal(await page.locator("nav[data-bottom-nav]").count(), 0);
    });
  });
});

describe("AC-REG-008 — The proposal is pre-selected", () => {
  it("AC-REG-008: each child starts in the proposed category with the saved details", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu", "Iida");
      const eetu = card(page, "Eetu");
      assert.equal(
        await selected(eetu.getByLabel("Sarja", { exact: true })),
        "P11 · U11 pojat – Ehdotettu",
      );
      assert.equal(await selected(eetu.getByLabel("Painoluokka")), "−30 kg");
      assert.equal(await eetu.getByLabel("Sähköposti").inputValue(), "sanna.lehtinen@example.com");
      assert.equal(
        await card(page, "Iida").getByLabel("Sähköposti").inputValue(),
        "iida.lehtinen@example.com",
      );
      await page.getByText("Tiedot on täytetty.").waitFor();
    });
  });

  it("warns about an ineligible category without refusing it, and returns with Back", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu");
      const eetu = card(page, "Eetu");
      await eetu.getByLabel("Sarja", { exact: true }).selectOption({ label: "M21 · U21 miehet" });
      await eetu.getByText("Sarja ei vastaa tietoja").waitFor();
      await eetu.getByText("Voit silti ilmoittaa.").waitFor();
      // The saved weight class is not one of this category's.
      await page.getByText("Tietoja puuttuu: Eetu Lehtinen").waitFor();
      // Only the step is in the address, never anything about a person (hard rule 2).
      assert.equal(new URL(page.url()).search, "?vaihe=2");
      await page.goBack();
      await persons(page).waitFor();
      assert.ok(await checkbox(page, "Eetu").isChecked(), "the choice is kept");
    });
  });
});

describe("AC-REG-010 — Contact details", () => {
  it("AC-REG-010: asks for an email when none is pre-filled, and checks it", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu");
      const email = card(page, "Eetu").getByLabel("Sähköposti");
      await email.fill("");
      await email.blur();
      await page.getByText("Anna sähköpostiosoite.").waitFor();
      await page.getByText("Tietoja puuttuu: Eetu Lehtinen").waitFor();
    });
  });
});

describe("AC-REG-003 — Review, sending and confirmation", () => {
  it("AC-REG-003: Sanna registers both children once, however often she presses", async () => {
    await withSanna({}, async (page) => {
      await sending(page, async (sent) => {
        await openForm(page, talvijudo);
        await choose(page, "Eetu", "Iida");
        await toReview(page);
        await page.getByText("P11 · U11 pojat −30 kg").waitFor();
        await page.getByText("T15 · U15 tytöt −44 kg").waitFor();
        await page.getByRole("button", { name: "Vahvista 2 ilmoittautumista" }).dblclick();
        await page.getByRole("heading", { name: "2 ilmoittautumista vahvistettu" }).waitFor();
        assert.equal(await page.getByText("Ilmoitettu", { exact: true }).count(), 2);
        assert.equal(sent.length, 1);
        assert.deepEqual(
          sent[0].body.entries.map(({ contactEmail }) => contactEmail),
          ["sanna.lehtinen@example.com", "iida.lehtinen@example.com"],
        );
        // No email is delivered yet (#212), so nothing here may say that one was sent.
        assert.doesNotMatch(await page.getByRole("main").innerText(), /lähetet|sähköposti/i);
        // Back doesn't return to a form that could send the same again.
        // Pressed before the address has changed, it leaves the confirmation in view.
        await page.waitForURL(/vaihe=valmis/);
        await page.goBack();
        await persons(page).getByText("Jo ilmoitettu").first().waitFor();
        assert.equal(await checkbox(page, "Eetu").isChecked(), false);
        // Another round doesn't count the ones confirmed before it (#388).
        await choose(page, "Sanna");
        const sanna = card(page, "Sanna");
        await sanna
          .getByLabel("Sarja", { exact: true })
          .selectOption({ label: "N · Naiset – Ehdotettu" });
        await sanna.getByLabel("Painoluokka").selectOption({ index: 1 });
        await toReview(page);
        await page.getByRole("button", { name: "Vahvista ilmoittautuminen" }).click();
        await page.getByRole("heading", { name: "1 ilmoittautuminen vahvistettu" }).waitFor();
      });
    });
  });

  it("AC-REG-012: says the place on the waiting list of a full competition", async () => {
    await withSanna({}, async (page) => {
      await sending(page, async () => {
        await openForm(page, pohjoinen);
        await choose(page, "Eetu");
        await toReview(page);
        await page.getByText("Jonoon", { exact: true }).waitFor();
        await page.getByRole("button", { name: "Vahvista ilmoittautuminen" }).click();
        await page.getByRole("heading", { name: "1 jonossa" }).waitFor();
        await page.getByText("Jonossa sijalla 7").waitFor();
      });
    });
  });

  it("AC-REG-007: an ineligible category is sent only when its warning is accepted", async () => {
    await withSanna({}, async (page) => {
      await sending(page, async (sent) => {
        await openForm(page, talvijudo);
        await choose(page, "Eetu");
        const eetu = card(page, "Eetu");
        await eetu.getByLabel("Sarja", { exact: true }).selectOption({ label: "M21 · U21 miehet" });
        await review(page).click();
        await eetu.getByText("Valitse painoluokka.").waitFor();
        await eetu.getByLabel("Painoluokka").selectOption({ index: 1 });
        await toReview(page);
        const confirm = page.getByRole("button", { name: "Vahvista ilmoittautuminen" });
        await confirm.click();
        await page.getByText("Hyväksy varoitus tai vaihda sarja.").waitFor();
        assert.equal(sent.length, 0);
        await page
          .getByRole("checkbox", { name: "Ilmoitan silti: Eetu Lehtinen" })
          .check({ force: true });
        await confirm.click();
        await page.getByRole("heading", { name: "1 ilmoittautuminen vahvistettu" }).waitFor();
        assert.equal(sent[0].body.entries[0].acceptWarnings, true);
      });
    });
  });

  it("sends again with the same key after no answer, and only the failed row after one", async () => {
    const keys = [];
    const prepare = (page) =>
      page.route(/\/entries$/, async (route) => {
        const request = route.request();
        if (request.method() !== "POST") return route.fallback();
        keys.push(request.headers()["idempotency-key"]);
        if (keys.length === 1) return route.abort();
        const problem = { type: "about:blank", title: "", status: 409, code: "already_entered" };
        await route.fulfill({
          json: {
            results: request
              .postDataJSON()
              .entries.map((_, index) =>
                index === 0
                  ? { index, outcome: "succeeded", status: "registered", queuePosition: null }
                  : { index, outcome: "failed", problem },
              ),
          },
        });
      });
    await withSanna({ prepare, width: 320, height: 640, text: 200 }, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu", "Iida");
      await toReview(page);
      const confirm = page.getByRole("button", { name: "Vahvista 2 ilmoittautumista" });
      await confirm.click();
      await page.getByText("Lähettäminen epäonnistui").waitFor();
      await confirm.click();
      await page.getByText("1 ilmoittautuminen vahvistettu").waitFor();
      await page.getByText("1 ilmoittautumista ei tallennettu").waitFor();
      await page.getByText("Henkilö on jo ilmoitettu tähän sarjaan.").waitFor();
      assert.equal(keys[0], keys[1]);
      // What was saved can be seen, beside trying the failed one again.
      await page.getByRole("main").getByRole("link", { name: "Ilmoittautumiset" }).waitFor();
      await fits(page);

      await page.getByRole("button", { name: "Korjaa ja yritä uudelleen" }).click();
      await card(page, "Iida").waitFor();
      assert.equal(await card(page, "Eetu").count(), 0);
      await toReview(page);
      await page.getByRole("button", { name: "Vahvista ilmoittautuminen" }).click();
      // The one saved before stays on the confirmation.
      await page.getByText("2 ilmoittautumista vahvistettu").waitFor();
      assert.notEqual(keys[2], keys[1]);
      await fits(page);
    });
  });

  it("starts from the persons after a reload, and stays there while they are chosen (#380)", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu");
      await page.reload();
      await persons(page).waitFor();
      await checkbox(page, "Eetu").check({ force: true });
      await checkbox(page, "Iida").check({ force: true });
      await next(page).waitFor();
      assert.equal(new URL(page.url()).search, "");
    });
  });
});

describe("Registrations", () => {
  const mine = (page) => page.getByRole("main");
  const group = (page, name) =>
    page.locator("section section").filter({ has: page.getByRole("heading", { name }) });
  const openMine = async (page) => {
    await page.goto(origin + "/omat/ilmoittautumiset", { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Tulevat kilpailut" }).waitFor();
  };

  it("AC-REG-016: Sanna changes Eetu's entry and then withdraws it", async () => {
    await withSanna({}, async (page) => {
      await sending(page, async () => {
        await openForm(page, talvijudo);
        await choose(page, "Eetu");
        await toReview(page);
        await page.getByRole("button", { name: "Vahvista ilmoittautuminen" }).click();
        await mine(page).getByRole("link", { name: "Ilmoittautumiset" }).click();

        const card = group(page, talvijudo);
        await card.getByText("Muutokset ja peruutukset 5.12.2026").waitFor();
        // Entries withdrawn by earlier runs stay in the list.
        await card.getByText("P11 · U11 pojat −30 kg").first().waitFor();
        await card.getByText("Ilmoittaja: Sanna Lehtinen").first().waitFor();
        await card.getByRole("link", { name: "Muuta: Eetu Lehtinen" }).click();
        await page.getByLabel("Painoluokka").selectOption("-34");
        await page.getByLabel("Puhelin").fill("");
        const patched = page.waitForRequest((request) => request.method() === "PATCH");
        await page.getByRole("button", { name: "Tallenna" }).click();
        assert.deepEqual((await patched).postDataJSON(), {
          weightClass: "-34",
          contactPhone: null,
          acceptWarnings: false,
        });
        await page.getByText("Muutokset on tallennettu.").waitFor();
        await card.getByText("P11 · U11 pojat −34 kg").first().waitFor();
        // The message isn't kept in the page's history.
        assert.equal(await page.evaluate(() => globalThis.history.state?.usr ?? null), null);

        await card.getByRole("button", { name: "Peru: Eetu Lehtinen" }).click();
        const dialog = page.getByRole("alertdialog");
        await dialog.getByRole("button", { name: "Älä peru" }).click();
        assert.equal(await dialog.count(), 0);
        await card.getByRole("button", { name: "Peru: Eetu Lehtinen" }).click();
        await dialog.getByRole("button", { name: "Kyllä, peru" }).click();
        await page.getByText("Ilmoittautuminen on peruttu.").waitFor();
        await card.getByText("Peruttu", { exact: true }).first().waitFor();
        assert.doesNotMatch(await mine(page).innerText(), /lähetet|sähköposti/i);
      });
    });
  });

  it("AC-REG-014, AC-REG-019: shows the place in the queue and what is closed", async () => {
    await withSanna({}, async (page) => {
      await openMine(page);
      await group(page, pohjoinen).getByText("Jonossa sijalla 3").waitFor();
      const lahti = group(page, "Lahden Marraskuun Judo 2026");
      await lahti.getByText("Muutosaika on päättynyt. Muissa muutoksissa").waitFor();
      assert.equal(await lahti.getByRole("button", { name: /^Peru/ }).count(), 0);
      await lahti.getByRole("link", { name: "Muuta yhteystietoja: Iida Lehtinen" }).click();
      await page.getByText("Voit muuttaa vain yhteystietoja.").waitFor();
      assert.equal(await page.getByLabel("Sarja", { exact: true }).count(), 0);
      // Omat shows the next ones and the way here (BR-UI-012).
      await page.goto(origin + "/omat", { waitUntil: "networkidle" });
      await mine(page).getByText("Jonossa sijalla 3").waitFor();
      await mine(page).getByRole("link", { name: "Kaikki ilmoittautumiset" }).click();
      await page.getByRole("heading", { name: "Tulevat kilpailut" }).waitFor();
    });
  });

  it("says when the entry has changed meanwhile, and when the new category is full", async () => {
    let answer = { status: 412, code: "version_mismatch" };
    const refuse = (route) =>
      route.fulfill({
        status: answer.status,
        contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", title: "", ...answer }),
      });
    const prepare = async (page) => {
      await page.route("**/withdraw", refuse);
      await page.route(/\/api\/v1\/entries\/[^/]+$/, (route) =>
        route.request().method() === "PATCH" ? refuse(route) : route.fallback(),
      );
    };
    await withSanna({ prepare }, async (page) => {
      await openMine(page);
      await page.getByRole("button", { name: "Peru: Iida Lehtinen" }).click();
      await page.getByRole("button", { name: "Kyllä, peru" }).click();
      await page.getByText("Ilmoittautuminen oli muuttunut").waitFor();

      await group(page, pohjoinen).getByRole("link", { name: "Muuta: Iida Lehtinen" }).click();
      await page.getByLabel("Puhelin").fill("040 000 0001");
      await page.getByRole("button", { name: "Tallenna" }).click();
      await page.getByText("Joku muu tallensi ensin").waitFor();
      answer = { status: 409, code: "category_full" };
      await page.getByRole("button", { name: "Tallenna" }).click();
      await page.getByText("Sarja on täynnä. Valitse toinen sarja.").waitFor();
    });
  });

  it("points to the calendar when there are none, and hides someone else's entry", async () => {
    const prepare = (page) =>
      page.route("**/me/entries*", (route) =>
        route.fulfill({ json: { items: [], nextCursor: null } }),
      );
    await withSanna({ prepare }, async (page) => {
      await page.goto(origin + "/omat/ilmoittautumiset", { waitUntil: "networkidle" });
      await page.getByText("Ei vielä ilmoittautumisia.").waitFor();
      await page.getByRole("link", { name: "Etsi kilpailu" }).waitFor();
      // Sofia Lindqvist's, made by her club.
      await page.goto(origin + "/omat/ilmoittautumiset/0193a5c0-0000-7000-8000-000000004710");
      await page.getByText("Ilmoittautumista ei löytynyt.").waitFor();
    });
  });

  // Iida's entry on Pohjoinen's waiting list twice over, the second in another category, made
  // up in the API's answers: nothing is written.
  const first = "Iida Lehtinen, T15 · U15 tytöt";
  const second = "Iida Lehtinen, T18 · U18 tytöt −52 kg";
  const twoEntries = (withdrawal) => {
    const left = { items: null };
    const prepare = async (page) => {
      await page.route("**/me/entries*", async (route) => {
        if (new URL(route.request().url()).searchParams.get("when") === "past") {
          return route.fulfill({ json: { items: [], nextCursor: null } });
        }
        if (!left.items) {
          const { items } = await (await route.fetch()).json();
          const entry = items.find(
            (each) => each.canWithdraw && each.participants[0].firstName === "Iida",
          );
          const category = {
            ...entry.category,
            id: "other",
            code: "T18",
            name: { fi: "U18 tytöt" },
          };
          left.items = [
            entry,
            { ...entry, id: "other", categoryId: "other", category, weightClass: "-52" },
          ];
        }
        return route.fulfill({ json: { items: left.items, nextCursor: null } });
      });
      await page.route("**/withdraw", (route) => withdrawal(route, left));
    };
    return prepare;
  };
  const focusedText = (page, text) =>
    page.waitForFunction((wanted) => document.activeElement?.textContent === wanted, text);

  it("tells two entries of one person apart, and keeps the focus after withdrawing", async () => {
    const prepare = twoEntries((route, left) => {
      const id = new URL(route.request().url()).pathname.split("/").at(-2);
      const entry = left.items.find((each) => each.id === id);
      left.items = left.items.filter((each) => each !== entry);
      return route.fulfill({ json: entry });
    });
    await withSanna({ prepare }, async (page) => {
      await openMine(page);
      const withdraw = (name) => page.getByRole("button", { name: new RegExp(`^Peru: ${name}`) });
      await page.getByRole("link", { name: `Muuta: ${second}`, exact: true }).waitFor();
      assert.equal(await withdraw(first).count(), 1);
      assert.equal(await withdraw(second).innerText(), "Peru");
      for (const name of [second, first]) {
        await withdraw(name).press("Enter");
        const dialog = page.getByRole("alertdialog", {
          name: new RegExp(`^Perutaanko ilmoittautuminen: ${name}`),
        });
        await dialog.getByRole("button", { name: "Kyllä, peru" }).press("Enter");
        await withdraw(name).waitFor({ state: "detached" });
        await focusedText(page, "Ilmoittautuminen on peruttu.");
      }
      // Also when nothing is left.
      await page.getByText("Ei vielä ilmoittautumisia.").waitFor();
    });
  });

  it("says that a withdrawal was refused, and reads the list again", async () => {
    const prepare = twoEntries((route, left) => {
      left.items = [];
      return route.fulfill({
        status: 404,
        contentType: "application/problem+json",
        body: JSON.stringify({
          type: "about:blank",
          title: "",
          status: 404,
          code: "not_found",
        }),
      });
    });
    await withSanna({ prepare }, async (page) => {
      await openMine(page);
      await page.getByRole("button", { name: `Peru: ${second}` }).click();
      await page.getByRole("button", { name: "Kyllä, peru" }).click();
      await page.getByText("Et voi enää perua tätä ilmoittautumista.").waitFor();
      await page.getByText("Ei vielä ilmoittautumisia.").waitFor();
      assert.equal(await page.getByRole("alertdialog").count(), 0);
      await focusedText(
        page,
        "Ilmoittautumista ei peruttuEt voi enää perua tätä ilmoittautumista.",
      );
    });
  });

  for (const [what, changes, says] of [
    ["a withdrawn entry", { status: "withdrawn" }, "Ilmoittautuminen on peruttu."],
    ["a removed entry", { status: "removed" }, "Ilmoittautuminen on poistettu."],
    ["a cancelled competition", { competition: "cancelled" }, "Kilpailu on peruttu"],
  ]) {
    it(`says why there is nothing to change: ${what}`, async () => {
      const prepare = (page) =>
        page.route(/\/api\/v1\/entries\/[^/]+$/, async (route) => {
          const response = await route.fetch();
          const entry = await response.json();
          await route.fulfill({
            response,
            json: {
              ...entry,
              status: changes.status ?? entry.status,
              competition: {
                ...entry.competition,
                status: changes.competition ?? entry.competition.status,
              },
              canChangeCategory: false,
              canChangeContact: false,
              canWithdraw: false,
            },
          });
        });
      await withSanna({ prepare }, async (page) => {
        await openMine(page);
        await group(page, pohjoinen)
          .getByRole("link", { name: /^Muuta: Iida/ })
          .click();
        await page.getByText(says, { exact: true }).waitFor();
        assert.equal(await page.getByText("Muutosaika on päättynyt.").count(), 0);
      });
    });
  }

  for (const { width, height, text } of [
    { width: 390, height: 844, text: 100 },
    { width: 320, height: 640, text: 200 },
  ]) {
    it(`AC-UI-006: the list and the form fit at ${String(width)} px, text at ${String(text)} %`, async () => {
      await withSanna({ width, height, text }, async (page) => {
        await openMine(page);
        await fits(page);
        await group(page, pohjoinen).getByRole("link", { name: "Muuta: Iida Lehtinen" }).click();
        await page.getByLabel("Painoluokka").waitFor();
        await fits(page);
        await page.goto(origin + "/omat", { waitUntil: "networkidle" });
        await fits(page);
      });
    });
  }
});

// Slice 4 from end to end (delivery-plan.md, issue #349).
describe("The family's registration", () => {
  it("BR-REG-021, BR-REG-023: Sanna registers, changes and withdraws; Iida sees only her own entry", async () => {
    const competitors = "/kilpailut/tampereen-talvijudo-2026/kilpailijat";
    // A visitor of their own: a browser that has the page may keep it for a minute, and only the
    // one that made the change reads it anew (api/conventions.md §10).
    const publicText = async () => {
      const context = await browser.newContext();
      try {
        const page = await context.newPage();
        await page.goto(origin + competitors, { waitUntil: "networkidle" });
        // The table and the phone's list are both in the page's text.
        return await page.getByRole("main").textContent();
      } finally {
        await context.close();
      }
    };
    await withSanna({}, async (page) => {
      await sending(page, async () => {
        await openForm(page, talvijudo);
        await choose(page, "Eetu", "Iida");
        await toReview(page);
        await page.getByRole("button", { name: /^Vahvista/ }).click();
        await page.getByRole("heading", { name: "2 ilmoittautumista vahvistettu" }).waitFor();
        await page.getByRole("main").getByRole("link", { name: "Ilmoittautumiset" }).click();
        const change = (first) => page.getByRole("link", { name: `Muuta: ${first} Lehtinen` });
        await change("Eetu").waitFor();

        // Pohjoinen has a waiting-list entry of Iida's as well, later in the list.
        await change("Iida").first().click();
        await page.getByText(talvijudo).waitFor();
        await page.getByLabel("Painoluokka").selectOption("-48");
        await page.getByRole("button", { name: "Tallenna" }).click();
        await page.getByText("Muutokset on tallennettu.").waitFor();

        await signedIn("Iida Lehtinen", {}, async (iidas) => {
          let list = await publicText();
          assert.match(list, /Lehtinen Eetu/);
          assert.match(list, /Lehtinen Iida/);

          await page.getByRole("button", { name: "Peru: Eetu Lehtinen" }).click();
          await page.getByRole("button", { name: "Kyllä, peru" }).click();
          await page.getByText("Ilmoittautuminen on peruttu.").waitFor();
          list = await publicText();
          assert.doesNotMatch(list, /Lehtinen Eetu/);
          assert.match(list, /Lehtinen Iida/);

          // Her own entry, made by her guardian, and not her brother's (BR-REG-021, BR-REG-023).
          await iidas.goto(origin + "/omat/ilmoittautumiset", { waitUntil: "networkidle" });
          await iidas.getByRole("heading", { name: talvijudo }).waitFor();
          const hers = await iidas.getByRole("main").innerText();
          assert.match(hers, /T15 · U15 tytöt −48 kg/);
          assert.match(hers, /Ilmoittaja: Sanna Lehtinen/);
          assert.doesNotMatch(hers, /Eetu/);
        });
      });
    });
  });

  it("BR-REG-021: after registering, the same browser shows the entry without a reload", async () => {
    await withSanna({}, async (page) => {
      // The tabs by their links, so that their data comes as when moving between pages.
      const tab = async (name) => {
        await page.getByRole("main").getByRole("link", { name, exact: true }).first().click();
        await page.waitForLoadState("networkidle");
      };
      const main = () => page.getByRole("main").innerText();
      const registered = async () =>
        Number(/(\d+)(?: \/ \d+ paikkaa täynnä| ilmoittautunut)/.exec(await main())?.[1]);
      const marker = async () =>
        (await page.context().cookies()).find((cookie) => cookie.name === "judokisa-changed");

      await sending(page, async () => {
        await openForm(page, talvijudo);
        await tab("Yleiskatsaus");
        await page.getByRole("heading", { name: "Sarjat" }).first().waitFor();
        const before = await registered();
        await tab("Kilpailijat");
        await page.getByRole("heading", { name: "Kilpailijat", exact: true }).waitFor();
        assert.doesNotMatch(await main(), /Lehtinen Eetu/);
        assert.equal(await marker(), undefined);

        await tab("Ilmoittautuminen");
        await persons(page).waitFor();
        await choose(page, "Eetu");
        await toReview(page);
        // Signing in and the dry run changed nothing.
        assert.equal(await marker(), undefined);
        await page.getByRole("button", { name: /^Vahvista/ }).click();
        await page.getByRole("heading", { name: "1 ilmoittautuminen vahvistettu" }).waitFor();
        const cookie = await marker();
        assert.match(cookie?.value ?? "", /^\d+$/);
        assert.equal(cookie?.path, "/");
        assert.equal(cookie?.sameSite, "Lax");

        await tab("Kilpailijat");
        await page
          .getByText("Lehtinen Eetu")
          .first()
          .waitFor({ state: "attached", timeout: 5_000 });
        await tab("Yleiskatsaus");
        await page.getByRole("heading", { name: "Sarjat" }).first().waitFor();
        assert.equal(await registered(), before + 1);
      });
    });
  });
});

describe("Someone who can register only themselves (#426)", () => {
  const withAino = (options, run) => signedIn("Aino Koskinen", options, run);
  const openOwn = (page) => openForm(page, talvijudo, detailsHeading(page));
  const isSend = (request) => request.method() === "POST" && !new URL(request.url()).search;
  const address = (page) => new URL(page.url()).pathname + new URL(page.url()).search;
  const formPath = "/kilpailut/tampereen-talvijudo-2026/ilmoittautuminen";

  it("starts from the categories in two steps, and Back leaves the form", async () => {
    await withAino({}, async (page) => {
      await openOwn(page);
      assert.equal(address(page), formPath);
      assert.equal(await persons(page).count(), 0);
      assert.equal(await back(page).count(), 0);
      assert.deepEqual(await steps(page), ["> 1Sarjat", "2Vahvistus"]);
      await page.getByText("Ilmoittaja: Aino Koskinen").waitFor();
      await page.goBack();
      await page.getByRole("main").getByRole("link", { name: "Ilmoittaudu" }).waitFor();
      assert.doesNotMatch(address(page), /ilmoittautuminen/);
    });
  });

  it("registers from start to finish, and proposes no second entry after it", async () => {
    await signedIn("Iida Lehtinen", {}, async (page) => {
      await sending(page, async (sent) => {
        await openOwn(page);
        await toReview(page);
        assert.equal(address(page), `${formPath}?vaihe=3`);
        assert.deepEqual(await steps(page), ["1Sarjat, valmis", "> 2Vahvistus"]);
        await back(page).click();
        await detailsHeading(page).waitFor();
        assert.equal(address(page), formPath);
        await toReview(page);
        await page.getByRole("button", { name: "Vahvista ilmoittautuminen" }).click();
        await page.getByRole("heading", { name: "1 ilmoittautuminen vahvistettu" }).waitFor();
        await page.waitForURL(/vaihe=valmis/);
        assert.deepEqual(await steps(page), ["1Sarjat, valmis", "2Vahvistus, valmis"]);
        assert.equal(sent.length, 1);

        await page.goBack();
        await detailsHeading(page).waitFor();
        await page.getByText("Jo ilmoitettu: T15").waitFor();
        assert.equal(await selected(page.getByLabel("Sarja", { exact: true })), "Valitse sarja");
        await review(page).click();
        await page.getByText("Valitse sarja.").waitFor();
        assert.equal(address(page), formPath);
      });
    });
  });

  it("shows the first step when a later step's address is opened or reloaded", async () => {
    await withAino({}, async (page) => {
      await openOwn(page);
      await toReview(page);
      for (const open of [
        () => page.reload(),
        () => page.goto(`${origin}${formPath}?vaihe=2`),
        () => page.goto(`${origin}${formPath}?vaihe=3`),
      ]) {
        await open();
        await detailsHeading(page).waitFor();
        await page.waitForURL((url) => url.search === "");
        assert.equal(await persons(page).count(), 0);
        assert.deepEqual(await steps(page), ["> 1Sarjat", "2Vahvistus"]);
      }
    });
  });

  it("keeps the choices for another try when the entry was not saved", async () => {
    let refused = false;
    const prepare = (page) =>
      page.route(/\/entries$/, async (route) => {
        if (refused || !isSend(route.request())) return route.fallback();
        refused = true;
        const problem = { type: "about:blank", title: "", status: 409, code: "category_full" };
        await route.fulfill({ json: { results: [{ index: 0, outcome: "failed", problem }] } });
      });
    await withAino({ prepare }, async (page) => {
      await sending(page, async (sent) => {
        await openOwn(page);
        await page.getByLabel("Puhelin").fill("040 000 0001");
        await toReview(page);
        const confirm = page.getByRole("button", { name: "Vahvista ilmoittautuminen" });
        await confirm.click();
        await page.getByText("1 ilmoittautumista ei tallennettu").waitFor();
        // Nothing was saved, so there is nothing to see in My registrations.
        assert.equal(
          await page.getByRole("main").getByRole("link", { name: "Ilmoittautumiset" }).count(),
          0,
        );
        await page.getByRole("button", { name: "Korjaa ja yritä uudelleen" }).click();
        await detailsHeading(page).waitFor();
        assert.equal(await page.getByLabel("Puhelin").inputValue(), "040 000 0001");
        assert.equal(address(page), formPath);
        await toReview(page);
        await confirm.click();
        await page.getByRole("heading", { name: "1 ilmoittautuminen vahvistettu" }).waitFor();
        assert.equal(sent.length, 2);
      });
    });
  });

  for (const { width, height, text } of [
    { width: 390, height: 844, text: 100 },
    { width: 320, height: 640, text: 200 },
  ]) {
    it(`says when nothing is left to enter, at ${String(width)} px, text at ${String(text)} %`, async () => {
      const prepare = (page) =>
        page.route("**/registration-options*", async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          const [aino] = body.items;
          aino.existingEntries = aino.categories.map(({ categoryId }, index) => ({
            entryId: `0193a5c0-0000-7000-8000-${String(index).padStart(12, "0")}`,
            categoryId,
            weightClass: null,
            status: "registered",
          }));
          await route.fulfill({ response, json: body });
        });
      await withAino({ prepare, width, height, text }, async (page) => {
        const message = page.getByText("Olet jo ilmoittautunut kaikkiin sarjoihin");
        await openForm(page, talvijudo, message);
        assert.equal(await review(page).count(), 0);
        assert.equal(await persons(page).count(), 0);
        await fits(page);
        await page.getByRole("main").getByRole("link", { name: "Ilmoittautumiset" }).click();
        await page.getByRole("heading", { name: "Tulevat kilpailut" }).waitFor();
      });
    });

    it(`fits the two steps at ${String(width)} px, text at ${String(text)} %`, async () => {
      await withAino({ width, height, text }, async (page) => {
        await openOwn(page);
        await fits(page);
        await toReview(page);
        await fits(page);
      });
    });
  }
});

describe("registration states", () => {
  it("says that a full competition has a waiting list and marks who is entered", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, pohjoinen);
      await page.getByText("Uudet ilmoittautumiset menevät jonoon").waitFor();
      await persons(page).getByText("Jo ilmoitettu").waitFor();
    });
  });

  it("asks for a missing date of birth first and saves it with the given version", async () => {
    let saved = null;
    const prepare = async (page) => {
      await page.route("**/registration-options*", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const eetu = body.items.find((item) => item.firstName === "Eetu");
        if (!saved) {
          Object.assign(eetu, { birthYear: null, personVersion: '"1"', proposedCategoryId: null });
        }
        body.extraFields = [
          {
            key: "camp",
            label: { fi: "Sunnuntain harjoitusleiri", en: null },
            type: "select",
            options: [{ fi: "kyllä", en: "yes" }],
            required: true,
          },
        ];
        await route.fulfill({ response, json: body });
      });
      await page.route("**/api/v1/persons/*", async (route) => {
        const request = route.request();
        if (request.method() !== "PATCH") return route.fallback();
        saved = { match: request.headers()["if-match"], body: request.postDataJSON() };
        await route.fulfill({ status: 204 });
      });
    };
    await withSanna({ prepare }, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu");
      const eetu = card(page, "Eetu");
      await eetu.getByText("Lisää ensin syntymäaika: Eetu Lehtinen").waitFor();
      assert.equal(await eetu.getByLabel("Sarja", { exact: true }).count(), 0);
      await eetu.getByRole("button", { name: "Tallenna syntymäaika" }).click();
      await eetu.getByText("Anna syntymäaika.").waitFor();
      await eetu.getByLabel("Syntymäaika (p.k.vvvv)").fill("14.3.2017");
      await eetu.getByRole("button", { name: "Tallenna syntymäaika" }).click();
      await eetu.getByLabel("Sarja", { exact: true }).waitFor();
      assert.deepEqual(saved, { match: '"1"', body: { dateOfBirth: "2017-03-14" } });
      await page.getByText("Tietoja puuttuu: Eetu Lehtinen").waitFor();
      await eetu.getByLabel("Sunnuntain harjoitusleiri").selectOption("kyllä");
      await page.getByText("Tiedot on täytetty.").waitFor();
    });
  });
});

describe("going on with something missing (#459)", () => {
  /** What has the focus: its label and whether it is marked invalid. */
  const focusedField = (page) =>
    page.evaluate(() => {
      const field = globalThis.document.activeElement;
      const label = field.labels?.[0] ?? field.closest("label");
      return `${label?.textContent ?? field.tagName}: ${field.getAttribute("aria-invalid")}`;
    });

  it("takes the focus to the first field that is wrong, at every press", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, talvijudo);
      await next(page).click();
      await page.waitForFunction(() => globalThis.document.activeElement?.type === "checkbox");
      await next(page).click();
      await page.waitForFunction(() => globalThis.document.activeElement?.type === "checkbox");
      await choose(page, "Eetu");
      const email = card(page, "Eetu").getByLabel("Sähköposti");
      await email.fill("");
      for (let press = 0; press < 2; press++) {
        // By keyboard: the email's own error, shown as the field is left, moves the button.
        await review(page).press("Enter");
        await page.waitForFunction(() => globalThis.document.activeElement?.type === "email");
      }
      assert.match(await focusedField(page), /Sähköposti.*: true/);
    });
  });

  it("marks a missing date of birth and takes the focus there", async () => {
    const prepare = (page) =>
      page.route("**/registration-options*", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const eetu = body.items.find((item) => item.firstName === "Eetu");
        Object.assign(eetu, { birthYear: null, personVersion: '"1"', proposedCategoryId: null });
        await route.fulfill({ response, json: body });
      });
    await withSanna({ prepare }, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu");
      await review(page).click();
      await card(page, "Eetu").getByText("Anna syntymäaika.").waitFor();
      await page.waitForFunction(
        () => globalThis.document.activeElement?.getAttribute("aria-invalid") === "true",
      );
      assert.match(await focusedField(page), /Syntymäaika/);
    });
  });
});

describe("whose field it is (#459)", () => {
  it("names each person's fields, so that the focus says whose one is wrong", async () => {
    const prepare = (page) =>
      page.route("**/registration-options*", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const [eetu, iida] = ["Eetu", "Iida"].map((first) =>
          body.items.find((item) => item.firstName === first),
        );
        Object.assign(eetu, { birthYear: null, personVersion: '"1"', proposedCategoryId: null });
        const other = { id: "0193a5c0-0000-7000-8000-000000009999", name: "Vantaan Jukara" };
        Object.assign(iida, { clubs: [...iida.clubs, other] });
        body.extraFields = [
          {
            key: "camp",
            label: { fi: "Sunnuntain harjoitusleiri", en: null },
            type: "text",
            required: true,
          },
        ];
        await route.fulfill({ response, json: body });
      });
    await withSanna({ prepare }, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu", "Iida");
      const fields = (first) => page.getByRole("group", { name: `${first} Lehtinen`, exact: true });
      const birthDate = fields("Eetu").getByLabel("Syntymäaika (p.k.vvvv)");
      await birthDate.waitFor();
      for (const label of ["Seura", "Sarja", "Painoluokka", "Sunnuntain harjoitusleiri"]) {
        await fields("Iida").getByLabel(label, { exact: true }).waitFor();
      }
      // The contact fields have the name from their own group, and only from it.
      assert.equal(await fields("Iida").getByLabel("Sähköposti").count(), 0);
      await page
        .getByRole("group", { name: /Yhteystiedot\s?: Iida Lehtinen/ })
        .getByLabel("Sähköposti")
        .waitFor();

      await review(page).click();
      await page.waitForFunction(
        () => globalThis.document.activeElement?.getAttribute("aria-invalid") === "true",
      );
      assert.ok(await birthDate.evaluate((field) => field === field.ownerDocument.activeElement));
    });
  });
});

describe("what changes while the form is open (#459)", () => {
  /** Changes one person in the options read after the first ones. */
  const later = (first, change) => {
    const state = { isChanged: false };
    state.prepare = (page) =>
      page.route("**/registration-options*", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const person = body.items.find((item) => item.firstName === first);
        change(person, state.isChanged);
        await route.fulfill({ response, json: body });
      });
    return state;
  };
  /** Going back from the review reads the options again. */
  const backFromReview = async (page) => {
    const read = page.waitForResponse((response) =>
      response.url().includes("registration-options"),
    );
    await back(page).click();
    await read;
  };

  it("drops someone with nothing left to enter, so that the others can be sent", async () => {
    const options = later("Eetu", (eetu, isChanged) => {
      if (!isChanged) return;
      eetu.existingEntries = eetu.categories.map(({ categoryId }, index) => ({
        entryId: `0193a5c0-0000-7000-8000-${String(index).padStart(12, "0")}`,
        categoryId,
        weightClass: null,
        status: "registered",
      }));
    });
    await withSanna({ prepare: options.prepare }, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu", "Iida");
      await toReview(page);
      options.isChanged = true;
      await backFromReview(page);
      await card(page, "Eetu").waitFor({ state: "detached" });
      await card(page, "Iida").waitFor();
      await toReview(page);
      await page.getByRole("button", { name: "Vahvista ilmoittautuminen" }).waitFor();
      await back(page).click();
      // The review has a button of the same name: the next one must be the details step's.
      await detailsHeading(page).waitFor();
      await back(page).click();
      await persons(page).waitFor();
      assert.equal(await checkbox(page, "Eetu").isChecked(), false);
      assert.equal(await checkbox(page, "Eetu").isDisabled(), true);
      assert.equal(await checkbox(page, "Iida").isChecked(), true);
    });
  });

  it("BR-REG-005: discards a club membership that has ended", async () => {
    const other = { id: "0193a5c0-0000-7000-8000-000000009999", name: "Vantaan Jukara" };
    let own;
    const options = later("Eetu", (eetu, isChanged) => {
      own = eetu.clubs[0];
      if (!isChanged) eetu.clubs = [own, other];
    });
    await withSanna({ prepare: options.prepare }, async (page) => {
      await openForm(page, talvijudo);
      await choose(page, "Eetu");
      await card(page, "Eetu").getByLabel("Seura").selectOption(other.id);
      // The made-up membership is only in the options, so the dry run is answered here.
      await page.route(/\/entries\?dryRun=true$/, (route) =>
        route.fulfill({
          json: {
            results: [
              { index: 0, outcome: "succeeded", status: "registered", queuePosition: null },
            ],
          },
        }),
      );
      await toReview(page);
      await page.getByText(other.name).waitFor();
      options.isChanged = true;
      await backFromReview(page);
      await card(page, "Eetu").getByLabel("Seura").waitFor({ state: "detached" });
      const checked = page.waitForRequest((request) => request.url().endsWith("dryRun=true"));
      await toReview(page);
      assert.equal((await checked).postDataJSON().entries[0].clubId, own.id);
    });
  });
});

describe("AC-UI-006 — The form's labels fit", () => {
  for (const { width, height, text } of [
    { width: 390, height: 844, text: 100 },
    { width: 320, height: 640, text: 200 },
  ]) {
    it(`the steps before sending at ${String(width)} px, text at ${String(text)} %`, async () => {
      await withSanna({ width, height, text }, async (page) => {
        await openForm(page, talvijudo);
        await fits(page);
        await choose(page, "Eetu", "Iida");
        await fits(page);
        await toReview(page);
        await fits(page);
      });
    });
  }
});
