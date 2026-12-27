// The private competitor record in a browser (features/competitor-record.md AC-REC-004, 005, 017
// and the states of its section 5), against the running local stack: run `pnpm dev`, then
// `pnpm test:e2e`. It only reads; a state that the sample data lacks is made in the answer.
/* global fetch, AbortSignal, window -- Node.js 24 and browser globals */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { layoutProblems, setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const id = (tail) => `0193a5c0-0000-7000-8000-00000000${tail}`;
const [IIDA, AINO, RONJA, UNKNOWN] = [id("4002"), id("4004"), id("4047"), id("ffff")];
const PHONE = { width: 390, height: 844 };
const WEB = { width: 1440, height: 900 };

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
  for (const path of ["/kirjaudu", "/omat/historia"]) {
    await page.goto(origin + path, { waitUntil: "networkidle" });
  }
  await page.close();
});

after(async () => {
  await browser?.close();
});

/** Signed in as the persona. `change` edits the record that the API gives. */
async function signedIn(persona, run, { viewport = PHONE, text, change } = {}) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (text) await setTextSize(page, text);
    if (change) {
      await page.route("**/persons/*/record", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: change(await response.json()) });
      });
    }
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: persona }).click();
    await page.waitForURL(origin + "/omat");
    const open = (path) => page.goto(origin + path, { waitUntil: "networkidle" });
    await run(page, page.getByRole("main"), open);
  } finally {
    await context.close();
  }
}

const clean = (texts) => texts.map((text) => text.replaceAll(/\s+/g, " ").trim());

describe("AC-REC-004 — Private record shows the whole career", () => {
  for (const [name, viewport, role] of [
    ["the web", WEB, "row"],
    ["a phone", PHONE, "listitem"],
  ]) {
    it(`AC-REC-004: from Omat to the figures, competitions and matches on ${name}`, async () => {
      await signedIn(
        "Aino Koskinen",
        async (page, main, open) => {
          await open("/omat");
          await main.getByRole("link", { name: "Kilpailuhistoria" }).click();
          await page.waitForURL(origin + "/omat/historia");
          await main.getByRole("heading", { level: 1, name: "Aino Koskinen" }).waitFor();
          const summary = main.getByRole("region", { name: "Yhteenveto" });
          assert.deepEqual(clean(await summary.getByRole("definition").allInnerTexts()), [
            "7",
            "1 2 ×",
            "2 2 ×",
            "3 2 ×",
            "17",
            "6",
            "74 %",
          ]);
          const espoo = main.getByRole(role).filter({ hasText: "Espoon Kevätjudo 2026" });
          await espoo.getByRole("img", { name: "3. sija", exact: true }).waitFor();
          assert.match(await espoo.innerText(), /2–1/);
          await espoo.getByText("2 voittoa, 1 tappio").waitFor();
          assert.deepEqual(await layoutProblems(page), []);

          const tabs = main.getByRole("navigation", { name: "Historian sivut" });
          await tabs.scrollIntoViewIfNeeded();
          const scrolled = await page.evaluate(() => window.scrollY);
          await tabs.getByRole("link", { name: "Ottelut" }).click();
          await page.waitForURL(origin + "/omat/historia?nakyma=ottelut");
          const matches = main.getByRole("listitem").filter({ hasText: /Voitto|Tappio/ });
          await matches.first().waitFor();
          assert.equal(await matches.count(), 23);
          assert.equal(await page.evaluate(() => window.scrollY), scrolled);

          const inEspoo = main
            .getByRole("region")
            .or(main.locator("section"))
            .filter({ has: page.getByRole("heading", { name: "Espoon Kevätjudo 2026" }) });
          const loss = inEspoo.getByRole("listitem").filter({ hasText: "Ronja Saarinen" });
          const text = clean([await loss.innerText()])[0];
          for (const part of ["Tappio", "JS Sakura, Kuopio", "Pisteet: Ippon", "Kierros: Välierä"])
            assert.ok(text.includes(part), `${part} in ${text}`);
          const emilia = clean(
            await matches.filter({ hasText: "Emilia Granholm" }).allInnerTexts(),
          );
          assert.equal(emilia.length, 2);
          for (const each of emilia) assert.doesNotMatch(each, /Tekniikka/);
          assert.deepEqual(await layoutProblems(page), []);
        },
        { viewport },
      );
    });
  }

  it("AC-REC-004: both tabs fit a narrow window with 200 % text", async () => {
    await signedIn(
      "Aino Koskinen",
      async (page, main, open) => {
        for (const [path, text] of [
          ["/omat/historia", "Savon Judo 2026"],
          ["/omat/historia?nakyma=ottelut", "Tilda Honkamäki"],
        ]) {
          await open(path);
          await main.getByText(text).filter({ visible: true }).first().waitFor();
          assert.deepEqual(await layoutProblems(page), []);
        }
      },
      { viewport: { width: 320, height: 844 }, text: 200 },
    );
  });
});

describe("AC-REC-005 — Only those with a right see the private record", () => {
  it("AC-REC-005: a guardian opens it from Henkilöt and sees for whom they act", async () => {
    await signedIn("Sanna Lehtinen", async (page, main, open) => {
      await open("/omat/henkilot");
      await main.getByRole("link", { name: "Kilpailuhistoria: Iida Lehtinen" }).click();
      await page.waitForURL(`${origin}/omat/henkilot/${IIDA}/historia`);
      await main.getByText("Toimit henkilön puolesta: Iida Lehtinen").waitFor();
      await main.getByText("Ei vielä tuloksia.").waitFor();
      assert.doesNotMatch(await main.innerText(), /%/);
      assert.deepEqual(await layoutProblems(page), []);
    });
  });

  it("AC-REC-005: for anyone else it looks like an unknown person's", async () => {
    await signedIn("Mikko Rantanen", async (page, main, open) => {
      const seen = [];
      for (const person of [AINO, UNKNOWN]) {
        await open(`/omat/henkilot/${person}/historia`);
        await main.getByRole("heading", { level: 1, name: "Sivua ei löytynyt" }).waitFor();
        seen.push(await main.innerText());
      }
      assert.equal(seen[0], seen[1]);
      assert.doesNotMatch(seen[0], /Aino|Koskinen/);
    });
  });
});

describe("AC-REC-017 — Opponents link only to visible pages", () => {
  it("AC-REC-017: a name is a link only when the answer gives a page", async () => {
    const hideMilla = (record) => ({
      ...record,
      matches: record.matches.map((match) =>
        match.opponent.name === "Milla Hyvönen"
          ? { ...match, opponent: { ...match.opponent, publicPageId: null } }
          : match,
      ),
    });
    await signedIn(
      "Aino Koskinen",
      async (_page, main, open) => {
        await open("/omat/historia?nakyma=ottelut");
        const ronja = main.getByRole("link", { name: "Ronja Saarinen" });
        assert.equal(await ronja.first().getAttribute("href"), `/kilpailijat/${RONJA}`);
        await main.getByText("Milla Hyvönen").first().waitFor();
        assert.equal(await main.getByRole("link", { name: "Milla Hyvönen" }).count(), 0);
      },
      { change: hideMilla },
    );
  });
});

describe("BR-REC-023 — The way to the class results", () => {
  // The seeded results have no classes, so the answer is given one.
  const published = (record) => {
    const withClass = (row) =>
      row.competition.name === "Savon Judo 2026" ? { ...row, classKey: "t18-57" } : row;
    return {
      ...record,
      history: record.history.map(withClass),
      matches: record.matches.map(withClass),
    };
  };

  for (const viewport of [PHONE, WEB]) {
    it(`BR-REC-023: from a competition and from its matches at ${String(viewport.width)} px`, async () => {
      await signedIn(
        "Aino Koskinen",
        async (page, main, open) => {
          for (const path of ["/omat/historia", "/omat/historia?nakyma=ottelut"]) {
            await open(path);
            const link = main
              .getByRole("link", { name: "Savon Judo 2026 tulokset T18 −57 kg" })
              .filter({ visible: true });
            assert.match(
              (await link.getAttribute("href")) ?? "",
              /^\/kilpailut\/savon-judo-2026\/tulokset\/t18-57$/,
            );
            // A competition without published results is plain text.
            assert.equal(await main.getByRole("link", { name: /Espoon Kevätjudo/ }).count(), 0);
            assert.deepEqual(await layoutProblems(page), []);
          }
        },
        { viewport, change: published },
      );
    });
  }
});

describe("The private record's states (features/competitor-record.md §5)", () => {
  it("BR-REC-009: a hidden public page is told in place of the link", async () => {
    await signedIn(
      "Aino Koskinen",
      async (page, main, open) => {
        await open("/omat/historia");
        await main.getByText("Julkinen sivusi on piilotettu").waitFor();
        assert.equal(await main.getByRole("link", { name: "Näytä julkinen sivu" }).count(), 0);
        const setting = main.getByRole("link", { name: "Siirry asetukseen" });
        assert.equal(await setting.getAttribute("href"), "/omat/tiedot#nakyvyys");
        assert.deepEqual(await layoutProblems(page), []);
        await setting.click();
        await page.waitForURL(`${origin}/omat/tiedot#nakyvyys`);
        await page.locator("#nakyvyys:focus").getByRole("switch").waitFor();
      },
      { change: (record) => ({ ...record, publicPage: "hidden" }) },
    );
  });

  it("says that a score is missing, leaves other gaps out, and shows a match nobody won", async () => {
    const gaps = { round: null, techniqueType: null, otherReason: null };
    const change = (record) => ({
      ...record,
      matches: record.matches.map((match, index) =>
        index === 0
          ? { ...match, ...gaps, winningScore: "not_available" }
          : index === 1
            ? { ...match, ...gaps, winningScore: null, result: null }
            : match,
      ),
    });
    await signedIn(
      "Aino Koskinen",
      async (page, main, open) => {
        await open("/omat/historia?nakyma=ottelut");
        const missing = main.getByRole("listitem").filter({ hasText: "Tietoja ei saatavilla" });
        assert.doesNotMatch(await missing.innerText(), /Tekniikka|Kierros/);
        const draw = main.getByRole("listitem").filter({ hasText: "Ei voittajaa" });
        assert.doesNotMatch(await draw.innerText(), /Pisteet|Voitto\b|Tappio/);
        assert.deepEqual(await layoutProblems(page), []);
      },
      { change },
    );
  });

  it("offers to try again after a failed read", async () => {
    await signedIn("Aino Koskinen", async (page, main, open) => {
      let isDown = true;
      await page.route("**/persons/*/record", (route) =>
        isDown ? route.abort() : route.continue(),
      );
      await open("/omat/historia");
      const retry = main.getByRole("button", { name: "Yritä uudelleen" });
      await retry.waitFor();
      isDown = false;
      await retry.click();
      await main.getByRole("heading", { level: 1, name: "Aino Koskinen" }).waitFor();
    });
  });
});
