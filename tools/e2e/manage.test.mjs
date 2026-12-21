// The management pages in a real browser, against the running local stack started with the
// sample data's "today" (README.md): signed in as a persona, so they are not in routes.mjs.
/* global fetch, AbortSignal, document -- Node.js 24 globals; document in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import { layoutProblems, setTextSize } from "./checks.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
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
});

after(async () => {
  await browser?.close();
});

/**
 * The layout problems of a management page. The tabs are one row that scrolls sideways
 * (design-system.md §5), so a tab scrolled out of view is not one.
 */
async function manageProblems(page) {
  const tab = /^<a> "(Asetukset|Sarjat|Lisäkentät|Henkilöstö|Video)" reaches outside the page$/;
  // CI's browser has no Finnish hyphenation, so words must also fit without it.
  await page.addStyleTag({ content: "* { hyphens: manual !important }" });
  return (await layoutProblems(page)).filter((problem) => !tab.test(problem));
}

/** A page signed in as the persona, in a context closed after `run`. */
async function signedIn(persona, options, run) {
  const context = await browser.newContext(options.context);
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    if (options.text) await setTextSize(page, options.text);
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: persona }).click();
    await page.getByText("Kirjautuneena " + persona).waitFor();
    await run(page);
  } finally {
    await context.close();
  }
}

describe("manager shell", () => {
  it("Leena opens her draft from My competitions and moves between the tabs", async () => {
    await signedIn("Leena Virtanen", {}, async (page) => {
      await page.getByRole("link", { name: "Omat kilpailut" }).first().click();
      await page.getByRole("heading", { level: 1, name: "Omat kilpailut" }).waitFor();
      const draft = page.locator("article", { hasText: "Espoon Kevätjudo 2027" });
      await draft.getByText("Luonnos").waitFor();
      await draft.getByText("Kilpailunjohtaja").waitFor();
      await draft.getByText(/puuttuu julkaisusta/).waitFor();

      // The keyboard opens the card and the tabs.
      await draft.getByRole("link").focus();
      await page.keyboard.press("Enter");
      await page.getByRole("heading", { level: 1, name: "Espoon Kevätjudo 2027" }).waitFor();
      const tabs = page.getByRole("navigation", { name: "Kilpailun hallinta" });
      assert.deepEqual(await tabs.getByRole("link").allTextContents(), [
        "Asetukset",
        "Sarjat",
        "Lisäkentät",
        "Henkilöstö",
        "Video",
      ]);
      await tabs.getByRole("link", { name: "Henkilöstö" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("heading", { level: 2, name: "Henkilöstö" }).waitFor();
      assert.equal(await tabs.locator("[aria-current=page]").textContent(), "Henkilöstö");
    });
  });

  it("someone who manages nothing has no link and sees an empty page", async () => {
    await signedIn("Jari Mäkelä", {}, async (page) => {
      await page.goto(origin + "/hallinta/kilpailut", { waitUntil: "networkidle" });
      await page.getByText("Sinulla ei ole hallittavia kilpailuja.").waitFor();
      assert.equal(await page.getByRole("link", { name: "Omat kilpailut" }).count(), 0);
    });
  });

  it("another competition is refused in words", async () => {
    await signedIn("Sanna Lehtinen", {}, async (page) => {
      await page.goto(origin + "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000207", {
        waitUntil: "networkidle",
      });
      await page.getByRole("heading", { name: "Et hallinnoi tätä kilpailua." }).waitFor();
    });
  });

  // AC-CMP-012 is verified by the API; this is the screen's part: define, reorder and save fields.
  it("Leena defines two extra fields, moves one up and saves the list; both are then removed again", async () => {
    await signedIn("Leena Virtanen", {}, async (page) => {
      await page.goto(
        origin + "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000205/lisakentat",
        {
          waitUntil: "networkidle",
        },
      );
      await page.getByRole("heading", { level: 2, name: "Lisäkentät" }).waitFor();
      const list = page.getByRole("list", { name: "Lisäkentät järjestyksessä" });
      const position = async (name) =>
        (await list.getByRole("listitem").allTextContents()).findIndex((text) =>
          text.trim().startsWith(name),
        );
      const save = async () => {
        await page.getByRole("button", { name: "Tallenna lisäkentät" }).click();
        await page.getByText("Lisäkentät tallennettu.").waitFor();
      };
      const define = async (name, type) => {
        await page.getByRole("button", { name: "Lisää lisäkenttä" }).click();
        const editor = page.getByRole("region", { name: "Uusi lisäkenttä" });
        await editor.getByRole("textbox", { name: "Suomeksi" }).first().fill(name);
        await editor.getByText(type, { exact: true }).click();
        await editor.getByRole("button", { name: "Valmis" }).click();
      };

      try {
        await define("Leiri", "Valintaruutu");
        await define("Majoitus", "Teksti");
        await save();

        // Majoitus comes after Leiri; Move up on Majoitus puts it in front of Leiri.
        const before = await position("Majoitus");
        assert.ok(before > 0, "Majoitus is after another field");
        await page.getByRole("button", { name: "Siirrä Majoitus ylös" }).click();
        assert.equal(await position("Majoitus"), before - 1);

        await save();
        await page.reload({ waitUntil: "networkidle" });
        assert.equal(await position("Majoitus"), before - 1);
      } finally {
        // Back to the list as it was, even when a step above failed.
        for (const name of ["Leiri", "Majoitus"]) {
          while ((await position(name)) >= 0) {
            await page
              .getByRole("button", { name: `Poista ${name}` })
              .first()
              .click();
          }
        }
        await save();
      }
    });
  });

  // AC-CMP-018: the Video tab's part, a stream address per tatami (the API checks the rules).
  // Sanna is the Video Operator of Lahden Marraskuun Judo 2026 (published), which may change its video.
  it("the Video Operator refuses an http address, saves a YouTube stream for tatami 1, and restores the address", async () => {
    await signedIn("Sanna Lehtinen", {}, async (page) => {
      const video = "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000201/video";
      await page.goto(origin + video, { waitUntil: "networkidle" });
      const tatami1 = page.getByRole("textbox", { name: "Tatami 1" });
      const original = await tatami1.inputValue();
      const save = () => page.getByRole("button", { name: "Tallenna video" }).click();
      try {
        await tatami1.fill("http://example.com/live");
        await save();
        await page.getByText("Tarkista 1 kenttä").waitFor();
        await page.getByText("Käytä YouTube- tai Vimeo-osoitetta.").first().waitFor();
        assert.equal(await page.getByText("Video tallennettu.").count(), 0);

        await tatami1.fill("https://www.youtube.com/live/P2Rsiwl2RYE");
        await page.getByText("YouTube", { exact: true }).waitFor();
        await save();
        await page.getByText("Video tallennettu.").waitFor();
        await page.reload({ waitUntil: "networkidle" });
        assert.equal(
          await page.getByRole("textbox", { name: "Tatami 1" }).inputValue(),
          "https://www.youtube.com/live/P2Rsiwl2RYE",
        );
      } finally {
        await page.goto(origin + video, { waitUntil: "networkidle" });
        await page.getByRole("textbox", { name: "Tatami 1" }).fill(original);
        await save();
        await page.getByText("Video tallennettu.").waitFor();
      }
    });
  });

  for (const { width, text } of [
    { width: 390, text: 100 },
    { width: 320, text: 200 },
  ]) {
    it(`AC-UI-006: the management pages fit at ${String(width)} px, text at ${String(text)} %`, async () => {
      const context = { viewport: { width, height: 844 } };
      await signedIn("Leena Virtanen", { context, text }, async (page) => {
        await page.goto(origin + "/hallinta/kilpailut", { waitUntil: "networkidle" });
        await page.getByText(/puuttuu julkaisusta/).waitFor();
        assert.deepEqual(await layoutProblems(page), []);
        await page.locator("article a", { hasText: "Espoon Kevätjudo 2027" }).click();
        await page.getByRole("heading", { level: 1, name: "Espoon Kevätjudo 2027" }).waitFor();
        await page.getByRole("region", { name: "Video", exact: true }).waitFor();
        assert.deepEqual(await manageProblems(page), []);
      });
    });
  }
});

describe("create competition", () => {
  const form = async (page) => {
    await page.getByRole("link", { name: "Omat kilpailut" }).first().click();
    await page.getByRole("link", { name: "Uusi kilpailu" }).click();
    await page.getByRole("heading", { level: 1, name: "Uusi kilpailu" }).waitFor();
  };

  it("AC-CMP-006: an Administrator creates a Muu competition with its default categories", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await form(page);
      // Sent empty, the form says what is missing and moves to the first of it.
      await page.getByRole("button", { name: "Luo luonnos" }).click();
      await page.getByText("Tämä tieto tarvitaan.").first().waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "name");

      await page.keyboard.type("Espoon Syysjudo 2027");
      await page.getByRole("radio", { name: "Muu" }).focus();
      await page.keyboard.press("Space");
      await page.getByLabel("Alkaa (p.k.vvvv)").fill("2.10.2027");
      await page.getByLabel("Päättyy (p.k.vvvv)").fill("2.10.2027");
      const answer = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/v1/competitions") && response.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Luo luonnos" }).press("Enter");
      const created = await (await answer).json();
      assert.equal(created.status, "draft");
      assert.equal(created.categories.length, 12);
      await page.getByRole("heading", { level: 1, name: "Espoon Syysjudo 2027" }).waitFor();
      assert.ok(page.url().endsWith(`/hallinta/kilpailut/${created.id}`));
    });
  });

  it("AC-CMP-005: a Commission member creates a KV competition and no other level", async () => {
    await signedIn("Antti Salo", {}, async (page) => {
      await form(page);
      await page.getByText("KV – kansainvälinen kilpailu").waitFor();
      assert.equal(await page.getByRole("radio").count(), 0);
      await page.getByLabel("Nimi").fill("Helsinki Open 2028");
      await page.getByLabel("Alkaa (p.k.vvvv)").fill("5.2.2028");
      await page.getByLabel("Päättyy (p.k.vvvv)").fill("6.2.2028");
      await page.getByRole("button", { name: "Luo luonnos" }).click();
      await page.getByRole("heading", { level: 1, name: "Helsinki Open 2028" }).waitFor();
    });
  });

  it("AC-CMP-005: a Coordinator is not offered the form", async () => {
    await signedIn("Petri Honkanen", {}, async (page) => {
      await page.goto(origin + "/hallinta/kilpailut/uusi", { waitUntil: "networkidle" });
      await page.getByText("Sinulla ei ole oikeutta luoda kilpailuja.").waitFor();
      assert.equal(await page.getByRole("button", { name: "Luo luonnos" }).count(), 0);
    });
  });

  it("AC-UI-006: the create form fits at 320 px, text at 200 %", async () => {
    const context = { viewport: { width: 320, height: 844 } };
    await signedIn("Kaisa Nieminen", { context, text: 200 }, async (page) => {
      await page.goto(origin + "/hallinta/kilpailut/uusi", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Luo luonnos" }).waitFor();
      assert.deepEqual(await layoutProblems(page), []);
    });
  });
});

describe("competition settings", () => {
  const espoo = "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000205";
  const section = (page, name) => page.getByRole("region", { name, exact: true });
  const save = (region) => region.getByRole("button", { name: "Tallenna" }).press("Enter");

  /** A new draft of the Administrator's own, so the seeded ones stay as they are. */
  async function newDraft(page, name) {
    await page.goto(origin + "/hallinta/kilpailut/uusi", { waitUntil: "networkidle" });
    await page.getByLabel("Nimi").fill(name);
    await page.getByRole("radio", { name: "Muu" }).check({ force: true });
    await page.getByLabel("Alkaa (p.k.vvvv)").fill("9.10.2027");
    await page.getByLabel("Päättyy (p.k.vvvv)").fill("9.10.2027");
    await page.getByRole("button", { name: "Luo luonnos" }).click();
    await page.getByRole("heading", { level: 1, name }).waitFor();
    await section(page, "Logistiikka").waitFor();
  }

  it("AC-CMP-013: saving shows what is wrong, and the checklist follows what is saved", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Lokakuun Judo 2027");
      const checklist = page.getByRole("region", { name: /kohtaa puuttuu/ });
      await checklist.getByRole("link", { name: "Katuosoite" }).click();
      await page.waitForFunction(() => document.activeElement?.id === "logistiikka");

      const dates = section(page, "Päivät ja ilmoittautuminen");
      const opens = dates.getByRole("group", { name: "Ilmoittautuminen alkaa" });
      await opens.getByLabel("Päivä (p.k.vvvv)").fill("1.11.2027");
      await opens.getByLabel("Kellonaika").fill("0.00");
      await save(dates);
      await dates.getByText("Päivät ja ajat ovat väärässä järjestyksessä.").first().waitFor();

      const logistics = section(page, "Logistiikka");
      await logistics.getByLabel("Katuosoite").fill("Esimerkkikatu 1");
      await logistics.getByLabel("Tatamien määrä").fill("0");
      await save(logistics);
      await logistics.getByText("Anna kokonaisluku sallituissa rajoissa.").waitFor();
      await logistics.getByLabel("Tatamien määrä").fill("2");
      await save(logistics);
      await logistics.getByRole("status").getByText("Tallennettu").waitFor();
      await checklist.getByRole("link", { name: "Katuosoite" }).waitFor({ state: "hidden" });

      const need = section(page, "Tuomaritarve");
      await need.getByRole("button", { name: "Lisää vähimmäistaso" }).press("Enter");
      await need.getByRole("button", { name: "Poista vähimmäistaso 1" }).press("Enter");
      await page.waitForFunction(
        () => document.activeElement?.textContent === "Lisää vähimmäistaso",
      );
    });
  });

  it("AC-API-002: a save after someone else's is refused and the saved values can be loaded", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Marraskuun Judo 2027");
      const other = await page.context().newPage();
      await other.goto(page.url(), { waitUntil: "networkidle" });
      const theirs = section(other, "Logistiikka");
      await theirs.getByLabel("Kilpailupaikka").fill("Korson judosali");
      await save(theirs);
      await theirs.getByRole("status").getByText("Tallennettu").waitFor();

      const mine = section(page, "Logistiikka");
      await mine.getByLabel("Kilpailupaikka").fill("Tapiolan judosali");
      await save(mine);
      await mine.getByText("Joku muu tallensi ensin").waitFor();
      assert.equal(await mine.getByLabel("Kilpailupaikka").inputValue(), "Tapiolan judosali");
      await mine.getByRole("button", { name: "Lataa tallennetut tiedot" }).click();
      await page.waitForFunction(
        () => document.querySelector("input[name=venueName]")?.value === "Korson judosali",
      );
    });
  });

  it("AC-CMP-008: the Competition Responsible edits logistics only", async () => {
    await signedIn("Heidi Laine", {}, async (page) => {
      await page.goto(origin + espoo, { waitUntil: "networkidle" });
      const basics = section(page, "Perustiedot");
      await basics.getByText("Vain kilpailunjohtaja voi muuttaa tätä.").waitFor();
      assert.equal(await basics.getByRole("button").count(), 0);
      assert.equal(await basics.getByRole("textbox").count(), 0);
      await section(page, "Logistiikka").getByRole("button", { name: "Tallenna" }).waitFor();
    });
  });

  it("AC-UI-006: the settings fit at 320 px, text at 200 %", async () => {
    const context = { viewport: { width: 320, height: 844 } };
    await signedIn("Leena Virtanen", { context, text: 200 }, async (page) => {
      await page.goto(origin + espoo, { waitUntil: "networkidle" });
      await section(page, "Video").waitFor();
      assert.deepEqual(await manageProblems(page), []);
    });
  });
});
