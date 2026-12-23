// The registration form in a real browser (features/registration.md §5; F4), signed in as a
// persona, against the running local stack started with the sample data's "today" (README.md).
// The entries made here are withdrawn at the end of each test. What the seed has no example of
// (a missing date of birth, extra fields, a failed row) is put into the API's answer on its way.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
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
async function withSanna({ width = 390, height = 844, text = 100, prepare }, run) {
  const context = await browser.newContext({ viewport: { width, height } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text !== 100) await setTextSize(page, text);
    await prepare?.(page);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("main").getByRole("button", { name: "Sanna Lehtinen" }).click();
    await page.getByText("Kirjautuneena Sanna Lehtinen").waitFor();
    await run(page);
  } finally {
    await context.close();
  }
}

/** To the form as a user goes, by links: the session stays in the page. */
async function openForm(page, competition) {
  await page.getByRole("main").getByRole("link", { name: "Kilpailukalenteriin" }).click();
  await page.getByRole("link", { name: competition }).first().click();
  await page.getByRole("main").getByRole("link", { name: "Ilmoittaudu", exact: true }).click();
  await persons(page).waitFor();
}

const persons = (page) => page.getByRole("group", { name: "Kenet ilmoitat?" });
const checkbox = (page, first) => page.getByRole("checkbox", { name: `${first} Lehtinen` });
const next = (page) => page.getByRole("button", { name: "Seuraava" });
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
        const { version } = await (await fetch(address, { headers })).json();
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
 * CI's browser has no Finnish hyphenation, so words must also fit without it. The action bar
 * sticks over content that scrolls under it, so it is laid out in its place for the check.
 */
async function fits(page) {
  await page.addStyleTag({
    content: "* { hyphens: manual !important } [data-action-bar] { position: static !important }",
  });
  assert.deepEqual(await layoutProblems(page), []);
}

describe("AC-REG-001 — Who can be registered", () => {
  it("AC-REG-001: Sanna can choose herself, Eetu and Iida, and must choose someone", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, talvijudo);
      assert.equal(await persons(page).getByRole("checkbox").count(), 3);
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
      assert.equal(await selected(eetu.getByLabel("Painoluokka")), "-30 kg");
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
        await page.getByText("P11 · U11 pojat -30 kg").waitFor();
        await page.getByText("T15 · U15 tytöt -44 kg").waitFor();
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
      });
    });
  });

  it("AC-REG-012: says the place on the waiting list of a full competition", async () => {
    await withSanna({}, async (page) => {
      await sending(page, async () => {
        await openForm(page, pohjoinen);
        await choose(page, "Eetu");
        await toReview(page);
        await page.getByText("Jonotuslistalle", { exact: true }).waitFor();
        await page.getByRole("button", { name: "Vahvista ilmoittautuminen" }).click();
        await page.getByRole("heading", { name: "1 jonotuslistalla" }).waitFor();
        await page.getByText("Jonotuslistalla 7.").waitFor();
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

describe("registration states", () => {
  it("says that a full competition has a waiting list and marks who is entered", async () => {
    await withSanna({}, async (page) => {
      await openForm(page, pohjoinen);
      await page.getByText("Uudet ilmoittautumiset menevät jonotuslistalle").waitFor();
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
