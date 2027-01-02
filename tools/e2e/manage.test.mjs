// The management pages in a real browser, against the running local stack started with the
// sample data's "today" (README.md): signed in as a persona, so they are not in routes.mjs.
/* global fetch, AbortSignal, document, window -- Node.js 24 globals; document in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { layoutProblems, setTextSize } from "./checks.mjs";
import { choosePersona } from "./sign-in.mjs";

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
  const tab =
    /^<a> "(Asetukset|Sarjat|Lisäkentät|Kilpailijat|Henkilöstö|Video|Tulokset)" reaches outside the page$/;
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
    await choosePersona(page, persona);
    await page.waitForURL(origin + "/omat");
    await run(page);
  } finally {
    await context.close();
  }
}

/** From the signed-in page to "Tasks" through Omat, as the web header leads. */
async function toMyCompetitions(page) {
  await page.getByRole("banner").getByRole("link", { name: "Omat" }).click();
  await page.getByRole("link", { name: "Kaikki tehtävät" }).click();
}

/** A new draft of the Administrator's own, so the seeded ones stay as they are. */
async function newDraft(page, name, day = "9.10.2027") {
  await page.goto(origin + "/hallinta/kilpailut/uusi", { waitUntil: "networkidle" });
  await page.getByLabel("Nimi").fill(name);
  await page.getByRole("radio", { name: "Muu" }).check({ force: true });
  await page.getByLabel("Alkaa (p.k.vvvv)").fill(day);
  await page.getByLabel("Päättyy (p.k.vvvv)").fill(day);
  await page.getByRole("button", { name: "Luo luonnos" }).click();
  await page.getByRole("heading", { level: 1, name }).waitFor();
  await section(page, "Logistiikka").waitFor();
}

/** Gives a new draft everything publishing needs, with registration ending on `closes`. */
async function completeSetup(page, { opens, closes, changes }) {
  const basics = section(page, "Perustiedot");
  await basics.getByLabel("Alue").selectOption({ label: "Etelä-Suomi" });
  await save(basics);
  await basics.getByRole("status").getByText("Tallennettu").waitFor();
  const dates = section(page, "Päivät ja ilmoittautuminen");
  for (const [group, [day, time]] of [
    ["Ilmoittautuminen alkaa", opens],
    ["Ilmoittautuminen päättyy", closes],
    ["Muutokset ja peruutukset sallittu asti", changes],
  ]) {
    const field = dates.getByRole("group", { name: group });
    await field.getByLabel("Päivä (p.k.vvvv)").fill(day);
    await field.getByLabel("Kellonaika").fill(time);
  }
  await save(dates);
  await dates.getByRole("status").getByText("Tallennettu").waitFor();
  const logistics = section(page, "Logistiikka");
  await logistics.getByLabel("Kilpailupaikka").fill("Tapiolan judosali");
  await logistics.getByLabel("Katuosoite").fill("Esimerkkikatu 1");
  await logistics.getByLabel("Kaupunki").fill("Espoo");
  await logistics.getByLabel("Tatamien määrä").fill("2");
  await save(logistics);
  await logistics.getByRole("status").getByText("Tallennettu").waitFor();
}

const section = (page, name) => page.getByRole("region", { name, exact: true });
const save = (region) => region.getByRole("button", { name: "Tallenna" }).press("Enter");

// A list entry for tests that answer the list requests themselves.
const fakeItem = {
  id: "",
  slug: "vanhentunut-tulos",
  name: "",
  status: "published",
  level: "Muu",
  area: null,
  city: "Espoo",
  startsOn: "2027-03-01",
  endsOn: "2027-03-01",
  registrationState: "not_open",
  registrationOpensAt: null,
  registrationClosesAt: null,
};

describe("manager shell", () => {
  it("Leena opens her draft from Tasks and moves between the tabs", async () => {
    await signedIn("Leena Virtanen", {}, async (page) => {
      await toMyCompetitions(page);
      await page.getByRole("heading", { level: 1, name: "Tehtävät" }).waitFor();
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
        "Kilpailijat",
        "Henkilöstö",
        "Video",
        "Tulokset",
      ]);
      await tabs.getByRole("link", { name: "Henkilöstö" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("heading", { level: 2, name: "Henkilöstö" }).waitFor();
      assert.equal(await tabs.locator("[aria-current=page]").textContent(), "Henkilöstö");
    });
  });

  it("an Administrator's list asks for one page and its cards' details, not for every competition", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      const requests = [];
      page.on("request", (request) =>
        requests.push(new URL(request.url()).pathname + new URL(request.url()).search),
      );
      await page.goto(origin + "/hallinta/kilpailut", { waitUntil: "networkidle" });
      await page.getByRole("heading", { level: 2, name: "Tulevat" }).waitFor();
      await page.waitForLoadState("networkidle");
      // The frame's one is for "Tehtävät": only the person's own staff competitions (#323).
      const all = requests.filter((path) => path.includes("/manage/competitions?when="));
      const lists = all.filter((path) => !path.includes("staff=me"));
      // Twice each in development, where React runs effects twice; never every page.
      assert.ok(lists.length <= 4, lists.join(" "));
      assert.ok(lists.every((path) => path.includes("limit=20")));
      assert.ok(all.length - lists.length <= 2, all.join(" "));
      // At most a page of 20 cards in each list (40; twice in development). The frame asks for
      // none: Kaisa is staff of no competition.
      const staff = requests.filter(
        (path) => path.includes("/staff") && !path.includes("staff=me"),
      );
      assert.ok(staff.length <= 80, `${String(staff.length)} staff requests`);
    });
  });

  it("a Show more that answers after the filters changed does not replace the new list", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      const stale = {
        ...fakeItem,
        id: "0193a5c0-0000-7000-8000-0000000009ff",
        name: "Vanhentunut Tulos",
      };
      let release = () => {};
      const held = new Promise((resolve) => (release = resolve));
      await page.route("**/api/v1/manage/competitions?*", async (route) => {
        const url = new URL(route.request().url());
        if (url.searchParams.get("cursor") === "next") {
          await held;
          await route.fulfill({ json: { items: [stale], nextCursor: null } });
          return;
        }
        const response = await route.fetch();
        const body = await response.json();
        // The first page of the unfiltered upcoming list claims there is more.
        // Not the frame's own list for "Tehtävät", which reads every page.
        const more =
          url.searchParams.get("when") === "upcoming" &&
          !url.searchParams.has("q") &&
          !url.searchParams.has("staff");
        await route.fulfill({
          response,
          json: { ...body, nextCursor: more ? "next" : body.nextCursor },
        });
      });
      await page.goto(origin + "/hallinta/kilpailut", { waitUntil: "networkidle" });
      const upcoming = page.getByRole("region", { name: "Tulevat" });
      await upcoming.getByRole("button", { name: "Näytä lisää" }).click();
      // The filter changes while the next page is on its way.
      await page.getByRole("searchbox").fill("pohjoisen");
      await page.getByRole("searchbox").press("Enter");
      await upcoming.getByRole("button", { name: "Näytä lisää" }).waitFor({ state: "hidden" });
      release();
      await page.waitForTimeout(500);
      assert.equal(await page.getByText("Vanhentunut Tulos").count(), 0);
    });
  });

  it("a failed Show more keeps the cards and says so next to the button; the count says there is more", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await page.route("**/api/v1/manage/competitions?*", async (route) => {
        const url = new URL(route.request().url());
        if (url.searchParams.get("cursor") === "next") {
          await route.fulfill({ status: 500, json: { status: 500 } });
          return;
        }
        const response = await route.fetch();
        const body = await response.json();
        const more = url.searchParams.get("when") === "upcoming";
        await route.fulfill({
          status: response.status(),
          headers: response.headers(),
          json: { ...body, nextCursor: more ? "next" : body.nextCursor },
        });
      });
      await page.goto(origin + "/hallinta/kilpailut", { waitUntil: "networkidle" });
      const upcoming = page.getByRole("region", { name: "Tulevat" });
      await upcoming.getByText(/^\d+\+ kilpailua$/).waitFor();
      const before = await upcoming.getByRole("article").count();
      await upcoming.getByRole("button", { name: "Näytä lisää" }).click();
      await upcoming
        .getByRole("alert")
        .getByText("Lisää ei saatu ladattua. Yritä uudelleen.")
        .waitFor();
      assert.equal(await upcoming.getByRole("article").count(), before);
      await upcoming.getByRole("button", { name: "Näytä lisää" }).waitFor();
    });
  });

  it("someone who manages nothing has no link and sees an empty page", async () => {
    await signedIn("Jari Mäkelä", {}, async (page) => {
      await page.goto(origin + "/hallinta/kilpailut", { waitUntil: "networkidle" });
      await page.getByText("Sinulla ei ole hallittavia kilpailuja.").waitFor();
      await page.getByRole("banner").getByRole("button", { name: "Jari Mäkelä" }).click();
      await page.getByRole("menu").waitFor();
      assert.equal(await page.getByRole("menuitem", { name: "Kaikki tehtävät" }).count(), 0);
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

  // BR-CMP-018: at most 20 extra fields. 19 are added to the database and removed again; the
  // 20th is only added to the editor, not saved.
  it("BR-CMP-018: the 20th extra field disables adding, and removing one allows it again", async () => {
    const draft = "0193a5c0-0000-7000-8000-000000000205";
    const db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
    const ids = Array.from(
      { length: 19 },
      (_, index) => `0193a5c0-0000-7000-8000-0000000049${String(20 + index)}`,
    );
    const remove = async () => {
      for (const id of ids) {
        await db.query("DELETE FROM extra_field_definitions WHERE id = $1", [id]);
      }
    };
    try {
      await remove();
      for (const [index, id] of ids.entries()) {
        const number = String(index + 1);
        await db.query(
          "INSERT INTO extra_field_definitions (id, competition_id, key, label_fi, type, required, position, created_at, updated_at) VALUES ($1, $2, $3, $4, 'text', false, $5, $6, $6)",
          [id, draft, `limit_${number}`, `Kysymys ${number}`, index + 1, "2026-11-22T08:00:00Z"],
        );
      }
      await signedIn("Leena Virtanen", {}, async (page) => {
        await page.goto(`${origin}/hallinta/kilpailut/${draft}/lisakentat`, {
          waitUntil: "networkidle",
        });
        const add = page.getByRole("button", { name: "Lisää lisäkenttä" });
        const limit = "Lisäkenttiä voi olla enintään 20.";
        const focused = () =>
          page.evaluate(
            () =>
              document.activeElement?.getAttribute("aria-label") ??
              document.activeElement?.textContent,
          );
        assert.equal(await add.isEnabled(), true);
        assert.equal(await page.getByText(limit).count(), 0);

        await add.press("Enter");
        const editor = page.getByRole("region", { name: "Uusi lisäkenttä" });
        await editor.getByRole("textbox", { name: "Suomeksi" }).first().fill("Leiri");
        await editor.getByRole("button", { name: "Valmis" }).press("Enter");
        await page.getByText(limit).waitFor();
        assert.equal(await add.isDisabled(), true);
        const description = await add.getAttribute("aria-describedby");
        assert.equal(await page.locator(`[id="${description}"]`).textContent(), limit);
        assert.equal(await focused(), "Muokkaa Leiri");

        await page.getByRole("button", { name: "Poista Kysymys 1", exact: true }).press("Enter");
        await page.getByText(limit).waitFor({ state: "detached" });
        assert.equal(await add.isEnabled(), true);
        assert.equal(await focused(), "Lisää lisäkenttä");
      });
    } finally {
      await remove();
      await db.end();
    }
  });

  // AC-CMP-018: the Video tab's part, a stream address per tatami (the API checks the rules).
  // Heidi is the Competition Responsible of Lahden Marraskuun Judo 2026 (published).
  it("AC-CMP-018: the Competition Responsible is refused an http address, saves a YouTube stream for tatami 1, and restores the address", async () => {
    await signedIn("Heidi Laine", {}, async (page) => {
      const video = "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000201/video";
      await page.goto(origin + video, { waitUntil: "networkidle" });
      const tatami1 = page.getByRole("textbox", { name: "Tatami 1" });
      const original = await tatami1.inputValue();
      const originalLayout = (await page.getByRole("radio", { name: /Ruudukko/ }).isChecked())
        ? "Ruudukko"
        : "Yksi kerrallaan";
      const save = () => page.getByRole("button", { name: "Tallenna video" }).click();
      try {
        await tatami1.fill("http://example.com/live");
        await save();
        await page.getByText("Tarkista 1 kenttä").waitFor();
        await page.getByText("Käytä YouTube- tai Vimeo-osoitetta.").first().waitFor();
        assert.equal(await page.getByText("Video tallennettu.").count(), 0);

        await tatami1.fill("https://www.youtube.com/live/P2Rsiwl2RYE");
        await page.getByText("YouTube", { exact: true }).waitFor();
        // The layout is chosen with the stream (AC-CMP-018: single_with_selector).
        await page.getByText("Yksi kerrallaan", { exact: true }).click();
        await save();
        await page.getByText("Video tallennettu.").waitFor();
        await page.reload({ waitUntil: "networkidle" });
        assert.equal(
          await page.getByRole("textbox", { name: "Tatami 1" }).inputValue(),
          "https://www.youtube.com/live/P2Rsiwl2RYE",
        );
        assert.equal(await page.getByRole("radio", { name: /Yksi kerrallaan/ }).isChecked(), true);
      } finally {
        await page.goto(origin + video, { waitUntil: "networkidle" });
        await page.getByRole("textbox", { name: "Tatami 1" }).fill(original);
        await page.getByText(originalLayout, { exact: true }).click();
        await save();
        await page.getByText("Video tallennettu.").waitFor();
      }
    });
  });

  // AC-CMP-016: the Competition Responsible of a completed competition replaces its tatami 1 stream.
  // Savon Judo 2026 has no Competition Responsible in the sample data, so the staff row is added here and removed
  // again, as the API tests do (BR-CMP-023 keeps the video editable after completion).
  it("AC-CMP-016: a Competition Responsible replaces the tatami 1 stream of a completed competition", async () => {
    const savo = "0193a5c0-0000-7000-8000-000000000207";
    const heidi = "0193a5c0-0000-7000-8000-000000004110";
    const staffId = "0193a5c0-0000-7000-8000-000000004905";
    const db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
    try {
      await db.query("DELETE FROM competition_staff WHERE id = $1", [staffId]);
      await db.query(
        "INSERT INTO competition_staff (id, account_id, competition_id, role) VALUES ($1, $2, $3, 'competition_responsible')",
        [staffId, heidi, savo],
      );
      await signedIn("Heidi Laine", {}, async (page) => {
        const video = `/hallinta/kilpailut/${savo}/video`;
        await page.goto(origin + video, { waitUntil: "networkidle" });
        const tatami1 = page.getByRole("textbox", { name: "Tatami 1" });
        const original = await tatami1.inputValue();
        const recording = "https://vimeo.com/76979871";
        const save = () => page.getByRole("button", { name: "Tallenna video" }).click();
        try {
          await tatami1.fill(recording);
          await page.getByText("Vimeo", { exact: true }).waitFor();
          await save();
          await page.getByText("Video tallennettu.").waitFor();
          await page.reload({ waitUntil: "networkidle" });
          assert.equal(
            await page.getByRole("textbox", { name: "Tatami 1" }).inputValue(),
            recording,
          );
        } finally {
          await page.goto(origin + video, { waitUntil: "networkidle" });
          await page.getByRole("textbox", { name: "Tatami 1" }).fill(original);
          await save();
          await page.getByText("Video tallennettu.").waitFor();
        }
      });
    } finally {
      await db.query("DELETE FROM competition_staff WHERE id = $1", [staffId]);
      await db.end();
    }
  });

  // BR-CMP-014: a tab that the person may open but not edit shows what is saved, with no editor.
  // Petri, of the Commission, sees the management pages of Lahden Marraskuun Judo 2026 but isn't
  // its staff; Heidi, its Competition Responsible, may not edit its extra fields.
  it("BR-CMP-014: a Commission member sees the video settings read-only", async () => {
    for (const { width, text } of [
      { width: 390, text: 100 },
      { width: 320, text: 200 },
    ]) {
      const context = { viewport: { width, height: 844 } };
      await signedIn("Petri Honkanen", { context, text }, async (page) => {
        await page.goto(origin + "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000201/video", {
          waitUntil: "networkidle",
        });
        const links = page.getByRole("region", { name: "Videolinkit" });
        await links.getByText("https://www.youtube.com/live/P2Rsiwl2RYE").waitFor();
        await links.getByText("Vain kilpailun henkilöstö voi muuttaa tätä.").waitFor();
        await page.getByRole("region", { name: "Asettelu" }).getByText("Ruudukko").waitFor();
        assert.equal(await page.getByRole("textbox").count(), 0);
        assert.equal(await page.getByRole("radio").count(), 0);
        assert.equal(await page.getByRole("button", { name: "Tallenna video" }).count(), 0);
        assert.deepEqual(await manageProblems(page), []);
      });
    }
  });

  it("BR-CMP-014: a Competition Responsible sees the extra fields read-only", async () => {
    const lahti = "0193a5c0-0000-7000-8000-000000000201";
    const fieldId = "0193a5c0-0000-7000-8000-000000004906";
    const db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
    const remove = () => db.query("DELETE FROM extra_field_definitions WHERE id = $1", [fieldId]);
    try {
      await remove();
      await db.query(
        "INSERT INTO extra_field_definitions (id, competition_id, key, label_fi, label_en, type, options, required, position, created_at, updated_at) VALUES ($1, $2, 'tatami', 'Tatami', 'Tatami', 'select', $3, false, 1, $4, $4)",
        [fieldId, lahti, JSON.stringify([{ fi: "1" }, { fi: "2" }]), "2026-11-22T08:00:00Z"],
      );
      await signedIn("Heidi Laine", {}, async (page) => {
        await page.goto(`${origin}/hallinta/kilpailut/${lahti}/lisakentat`, {
          waitUntil: "networkidle",
        });
        const fields = page.getByRole("region", { name: "Lisäkentät", exact: true });
        await fields.getByText("Vain kilpailunjohtaja voi muuttaa tätä.").waitFor();
        await fields.getByRole("listitem").getByText("Vaihtoehdot: 1, 2").waitFor();
        assert.equal(await fields.getByRole("button").count(), 0);
        assert.equal(await page.getByRole("button", { name: "Tallenna lisäkentät" }).count(), 0);
      });
    } finally {
      await remove();
      await db.end();
    }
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

/** Leena has the role Competition Organizer for the time of `run` (AC-CMP-005). */
async function withLeenaOrganizer(run) {
  const id = "0193a5c0-0000-7000-8000-000000004490";
  const db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
  const remove = () => db.query("DELETE FROM federation_roles WHERE id = $1", [id]);
  try {
    await remove();
    await db.query(
      "INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'competition_organizer')",
      [id, "0193a5c0-0000-7000-8000-000000004106"],
    );
    await run();
  } finally {
    await remove();
    await db.end();
  }
}

describe("create competition", () => {
  const form = async (page) => {
    await toMyCompetitions(page);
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

  for (const [persona, name, level, day, prepare] of [
    ["Antti Salo", "Helsinki Open 2028", "KV", "5.2.2028", (run) => run()],
    ["Leena Virtanen", "Espoon Syysjudo 2027", "Muu", "2.10.2027", withLeenaOrganizer],
  ]) {
    it(`AC-CMP-005: the creator of a ${level} draft can edit it immediately`, async () => {
      const create = () =>
        signedIn(persona, {}, async (page) => {
          await form(page);
          await page.getByRole("radio", { name: "KV", exact: true }).waitFor();
          await page.getByRole("radio", { name: "Muu", exact: true }).waitFor();
          await page.getByLabel("Nimi").fill(name);
          await page.getByRole("radio", { name: level, exact: true }).check({ force: true });
          await page.getByLabel("Alkaa (p.k.vvvv)").fill(day);
          await page.getByLabel("Päättyy (p.k.vvvv)").fill(day);
          await page.getByRole("button", { name: "Luo luonnos" }).click();
          await page.getByRole("heading", { level: 1, name }).waitFor();
          await section(page, "Perustiedot").getByRole("button", { name: "Tallenna" }).waitFor();
        });
      await prepare(create);
    });
  }

  for (const persona of ["Ville Mattila", "Leena Virtanen"]) {
    it(`AC-CMP-005: ${persona}, without a role that creates, is not offered the form`, async () => {
      await signedIn(persona, {}, async (page) => {
        await page.goto(origin + "/hallinta/kilpailut/uusi", { waitUntil: "networkidle" });
        await page.getByText("Sinulla ei ole oikeutta luoda kilpailuja.").waitFor();
        assert.equal(await page.getByRole("button", { name: "Luo luonnos" }).count(), 0);
      });
    });
  }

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

  it("AC-CMP-008: of the settings, the Competition Responsible edits the logistics only", async () => {
    await signedIn("Heidi Laine", {}, async (page) => {
      await page.goto(origin + espoo, { waitUntil: "networkidle" });
      const basics = section(page, "Perustiedot");
      await basics.getByText("Vain kilpailunjohtaja voi muuttaa tätä.").waitFor();
      assert.equal(await basics.getByRole("button").count(), 0);
      assert.equal(await basics.getByRole("textbox").count(), 0);
      // The Responsible saves the logistics.
      const logistics = section(page, "Logistiikka");
      const before = await logistics.getByLabel("Tatamien määrä").inputValue();
      const changed = before === "3" ? "4" : "3";
      await logistics.getByLabel("Tatamien määrä").fill(changed);
      await save(logistics);
      await logistics.getByRole("status").getByText("Tallennettu").waitFor();
      await page.reload({ waitUntil: "networkidle" });
      const again = section(page, "Logistiikka");
      assert.equal(await again.getByLabel("Tatamien määrä").inputValue(), changed);
      // Put it back for the other tests.
      await again.getByLabel("Tatamien määrä").fill(before);
      await save(again);
      await again.getByRole("status").getByText("Tallennettu").waitFor();
    });
  });

  it("BR-CMP-014: the settings and categories stay editable when the staff list can't be read", async () => {
    await signedIn("Leena Virtanen", {}, async (page) => {
      // The frame reads it for "Tehtävät"; what the manager may edit doesn't depend on it.
      await page.route("**/api/v1/competitions/*/staff", (route) => route.abort());
      await page.goto(origin + espoo, { waitUntil: "networkidle" });
      const basics = section(page, "Perustiedot");
      await basics.getByRole("button", { name: "Tallenna" }).waitFor();
      await section(page, "Logistiikka").getByRole("button", { name: "Tallenna" }).waitFor();
      assert.equal(await page.getByText("Vain kilpailunjohtaja voi muuttaa tätä.").count(), 0);
      // Changing to KV needs a role that creates KV competitions (BR-CMP-007).
      const levels = await basics.getByLabel("Taso").locator("option").allTextContents();
      assert.ok(levels.length > 1);
      assert.ok(!levels.includes("KV"));
      await page.goto(`${origin}${espoo}/sarjat`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Lisää sarja" }).waitFor();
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

describe("competition categories", () => {
  // Vantaan Kesäjudo 2027 has entries in some categories (sample data).
  const vantaa = "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000208/sarjat";

  it("AC-CMP-010: weight classes are validated; categories are added, moved and deleted", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Huhtikuun Judo 2027");
      await page.goto(page.url().replace(/#.*$/, "") + "/sarjat", { waitUntil: "networkidle" });
      const list = page.getByRole("list", { name: "Sarjat kilpailujärjestyksessä" });

      // The keyboard adds a category, and each class with Enter.
      await page.getByRole("button", { name: "Lisää sarja" }).press("Enter");
      const add = page.getByRole("form", { name: "Uusi sarja" });
      await add.getByLabel("Koodi").fill("X15");
      await add.getByLabel("Nimi suomeksi").fill("U15 sekasarja");
      await add.getByRole("button", { name: "Lisää sarja" }).press("Enter");
      await add.getByText("Lisää vähintään yksi painoluokka.").waitFor();
      const weight = add.getByRole("textbox", { name: "Lisää painoluokka" });
      for (const label of ["-34", "-38", "-42", "+42"]) {
        await weight.fill(label);
        await weight.press("Enter");
      }
      await add.getByRole("button", { name: "Lisää sarja" }).press("Enter");
      await page.getByRole("status").getByText("Sarja lisätty").waitFor();
      const classes = () => list.getByRole("list", { name: "X15: painoluokat" });
      await classes().getByText("+42 kg").waitFor();
      assert.equal(await classes().getByRole("listitem").count(), 4);
      // A draft can have no entries: only weights, in the list and in the editor (BR-REG-121).
      assert.deepEqual(await classes().getByRole("listitem").allInnerTexts(), [
        "X15\n−34 kg",
        "X15\n−38 kg",
        "X15\n−42 kg",
        "X15\n+42 kg",
      ]);
      assert.equal(await page.getByRole("list", { name: "Selite" }).count(), 0);
      assert.equal(await list.getByText(/ilm\./).count(), 0);

      // The + class must match the class before it.
      await list.getByRole("button", { name: "Muokkaa sarjaa X15" }).press("Enter");
      const edit = page.getByRole("form", { name: "Muokkaa sarjaa X15" });
      assert.equal(await edit.getByText(/ilmoittautunut/).count(), 0);
      assert.deepEqual(
        await edit
          .getByRole("list", { name: "Sarjan painoluokat" })
          .getByRole("listitem")
          .allInnerTexts(),
        ["−34 kg", "−38 kg", "−42 kg", "+42 kg"],
      );
      await edit.getByRole("button", { name: "Poista painoluokka −42" }).press("Enter");
      await edit.getByRole("button", { name: "Tallenna sarja" }).press("Enter");
      await edit.getByText(/luokan rajan pitää olla sama/).waitFor();
      await edit.getByRole("button", { name: "Poista painoluokka +42" }).press("Enter");
      await edit.getByRole("button", { name: "Tallenna sarja" }).press("Enter");
      await page.getByRole("status").getByText("Tallennettu").waitFor();
      await classes().getByText("+42 kg").waitFor({ state: "detached" });
      assert.equal(await classes().getByRole("listitem").count(), 2);
      await page.waitForFunction(
        () => document.activeElement?.getAttribute("aria-label") === "Muokkaa sarjaa X15",
      );

      const codes = () => list.locator("li span.font-display").allTextContents();
      const before = await codes();
      await list.getByRole("button", { name: "Siirrä X15 ylös" }).press("Enter");
      await page.getByRole("status").getByText("Tallennettu").waitFor();
      await page.reload({ waitUntil: "networkidle" });
      await list.waitFor();
      assert.equal((await codes()).indexOf("X15"), before.indexOf("X15") - 1);

      await list.getByRole("button", { name: "Poista sarja X15" }).press("Enter");
      await page.getByRole("alertdialog").getByRole("button", { name: "Poista sarja" }).click();
      await page.getByRole("status").getByText("Sarja poistettu").waitFor();
      assert.equal((await codes()).includes("X15"), false);
    });
  });

  it("AC-REG-120: a category with entries can't be deleted, only its empty classes removed", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await page.goto(origin + vantaa, { waitUntil: "networkidle" });
      const list = page.getByRole("list", { name: "Sarjat kilpailujärjestyksessä" });
      const row = list.locator("li", { hasText: /[1-9] ilm\./ }).first();
      assert.equal(await row.getByRole("button", { name: /^Poista sarja/ }).isDisabled(), true);
      await row.getByRole("button", { name: /^Muokkaa sarjaa/ }).click();
      const form = page.getByRole("form", { name: /^Muokkaa sarjaa/ });
      await form.getByText(/Lukittua painoluokkaa ei voi poistaa/).waitFor();
      const classes = form.getByRole("list", { name: "Sarjan painoluokat" }).getByRole("listitem");
      const locked = classes.filter({ hasText: "Lukittu" });
      assert.ok((await locked.count()) > 0);
      assert.equal(await locked.getByRole("button").count(), 0);
      assert.equal(
        await form.getByRole("button", { name: /^Poista painoluokka/ }).count(),
        (await classes.count()) - (await locked.count()),
      );
      const remove = page.getByRole("button", { name: "Poista sarja", exact: true });
      assert.equal(await remove.isDisabled(), true);
      await page.getByText(/(Se|Ne) pitää siirtää toiseen sarjaan .* Peruminen ei riitä/).waitFor();
    });
  });

  it("AC-UI-006: the categories fit at 320 px, text at 200 %", async () => {
    const context = { viewport: { width: 320, height: 844 } };
    await signedIn("Kaisa Nieminen", { context, text: 200 }, async (page) => {
      await page.goto(origin + vantaa, { waitUntil: "networkidle" });
      await page.getByRole("list", { name: "Sarjat kilpailujärjestyksessä" }).waitFor();
      assert.deepEqual(await manageProblems(page), []);
      await page.getByRole("button", { name: "Muokkaa sarjaa M", exact: true }).click();
      await page.getByRole("form", { name: "Muokkaa sarjaa M", exact: true }).waitFor();
      // At the top: the sticky header would otherwise lie over the scrolled content.
      await page.evaluate(() => window.scrollTo(0, 0));
      assert.deepEqual(await manageProblems(page), []);
    });
  });
});

describe("entries per weight class", () => {
  const talvijudo = "0193a5c0-0000-7000-8000-000000000202";
  const p11 = "0193a5c0-0000-7000-8000-000000040206";
  const staffId = "0193a5c0-0000-7000-8000-000000990103";
  const tab = `${origin}/hallinta/kilpailut/${talvijudo}/sarjat`;
  let db;
  let entries;
  let weightClasses;

  const query = (text, values) => db.query(text, values);

  before(async () => {
    db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
    await query(
      `INSERT INTO competition_staff (id, account_id, competition_id, role)
       VALUES ($1, '0193a5c0-0000-7000-8000-000000004106', $2, 'competition_manager')
       ON CONFLICT (id) DO NOTHING`,
      [staffId, talvijudo],
    );
    ({ rows: entries } = await query(
      "SELECT id, weight_class, status FROM entries WHERE category_id = $1",
      [p11],
    ));
    ({ rows: weightClasses } = await query(
      "SELECT * FROM category_weight_classes WHERE category_id = $1",
      [p11],
    ));
  });

  after(async () => {
    if (!db) return;
    await query("DELETE FROM competition_staff WHERE id = $1", [staffId]);
    for (const entry of entries ?? []) {
      await query("UPDATE entries SET weight_class = $2, status = $3 WHERE id = $1", [
        entry.id,
        entry.weight_class,
        entry.status,
      ]);
    }
    if (weightClasses?.length) {
      await query("DELETE FROM category_weight_classes WHERE category_id = $1", [p11]);
      for (const row of weightClasses) {
        const columns = Object.keys(row);
        await query(
          `INSERT INTO category_weight_classes (${columns.join(", ")})
           VALUES (${columns.map((_, index) => `$${String(index + 1)}`).join(", ")})`,
          Object.values(row),
        );
      }
    }
    await db.end();
  });

  /** Puts `count` of P11's entries in the class and the rest of that class in -38. */
  async function leave(weightClass, count) {
    await query(
      "UPDATE entries SET weight_class = '-38' WHERE category_id = $1 AND weight_class = $2",
      [p11, weightClass],
    );
    await query(
      `UPDATE entries SET weight_class = $2 WHERE id IN (
         SELECT id FROM entries WHERE category_id = $1 AND weight_class = '-38'
            AND status = 'registered' ORDER BY id LIMIT $3)`,
      [p11, weightClass, count],
    );
  }

  const classList = (page) => page.getByRole("list", { name: "P11: painoluokat" });
  const tile = (page, weight) =>
    classList(page)
      .getByRole("listitem")
      .filter({ hasText: `${weight} kg` });

  /** P11 with one class of each kind: few, more, empty and only waiting. */
  async function arrange() {
    await leave("-34", 1);
    await leave("-30", 5);
    await leave("-27", 0);
    await leave("-42", 2);
    await query(
      "UPDATE entries SET status = 'waitlisted' WHERE category_id = $1 AND weight_class = '-42'",
      [p11],
    );
  }

  const badge = (page, name) => classList(page).getByText(`P11 ${name}`, { exact: true });

  it("AC-REG-118: a small class is marked and opens the Competitors tab filtered to it", async () => {
    await arrange();
    const { rows } = await query(
      `SELECT count(*)::integer AS few FROM (
         SELECT 1 FROM entries WHERE competition_id = $1 AND status = 'registered'
            AND weight_class IS NOT NULL
          GROUP BY category_id, weight_class HAVING count(*) <= 2) classes`,
      [talvijudo],
    );
    await signedIn("Leena Virtanen", {}, async (page) => {
      await page.goto(tab, { waitUntil: "networkidle" });
      // In words for a screen reader, with no words shown.
      await badge(page, "−34 kg, 1 kilpailija, vähän kilpailijoita").waitFor();
      await badge(page, "−30 kg, 5 kilpailijaa").waitFor();
      await badge(page, "−27 kg, ei kilpailijoita").waitFor();
      await badge(page, "−42 kg, ei ilmoittautuneita, 2 jonossa").waitFor();
      for (const [weight, shown] of [
        ["−34", "1"],
        ["−30", "5"],
        ["−27", "0"],
        ["−42", "2"],
      ]) {
        const text = await tile(page, weight).locator("span[aria-hidden=true]").allInnerTexts();
        assert.deepEqual(text, [`${weight} kg`, shown]);
      }
      assert.equal(await tile(page, "−42").locator("svg").count(), 1, "a clock");
      assert.equal(await tile(page, "−27").getByRole("link").count(), 0);
      assert.equal(await tile(page, "−42").getByRole("link").count(), 0);

      const legend = page.getByRole("list", { name: "Selite" });
      assert.equal(await legend.count(), 1);
      await legend.getByText(`Vähän kilpailijoita (${String(rows[0].few)} luokkaa)`).waitFor();
      await legend.getByText("Vain jonossa olevia").waitFor();
      await legend.getByText("Ei kilpailijoita").waitFor();

      await classList(page)
        .getByRole("link", { name: "P11 −34 kg, 1 kilpailija, vähän kilpailijoita" })
        .press("Enter");
      await page.getByRole("heading", { level: 2, name: "Kilpailijat" }).waitFor();
      assert.equal(new URL(page.url()).search, `?sarja=${p11}&paino=-34`);
      await page
        .getByRole("status")
        .getByText(/^1 \/ \d+ kilpailijaa$/)
        .waitFor();
      assert.equal(await page.getByLabel("Sarja", { exact: true }).inputValue(), p11);
      assert.equal(await page.getByLabel("Paino").inputValue(), "-34");
    });
  });

  it("AC-UI-006: the class badges and their legend fit at 320 px, text at 200 %", async () => {
    await arrange();
    const context = { viewport: { width: 320, height: 844 } };
    await signedIn("Leena Virtanen", { context, text: 200 }, async (page) => {
      await page.goto(tab, { waitUntil: "networkidle" });
      await badge(page, "−42 kg, ei ilmoittautuneita, 2 jonossa").waitFor();
      assert.deepEqual(await manageProblems(page), []);
    });
  });

  it("BR-REG-121: the tab reads the competition once when opened, and again from another tab", async () => {
    await signedIn("Leena Virtanen", {}, async (page) => {
      let reads = 0;
      page.on("request", (request) => {
        if (request.url().endsWith(`/manage/competitions/${talvijudo}`)) reads += 1;
      });
      const loaded = async (path) => {
        reads = 0;
        await page.goto(`${origin}/hallinta/kilpailut/${talvijudo}${path}`, {
          waitUntil: "networkidle",
        });
        await page.getByRole("heading", { level: 2 }).first().waitFor();
        await page.waitForLoadState("networkidle");
        return reads;
      };
      // Whatever the frame reads by itself, Categories adds nothing to it.
      const settings = await loaded("");
      assert.ok(settings > 0);
      assert.equal(await loaded("/sarjat"), settings);

      const tabs = page.getByRole("navigation", { name: "Kilpailun hallinta" });
      await tabs.getByRole("link", { name: "Kilpailijat" }).click();
      await page.getByRole("heading", { level: 2, name: "Kilpailijat" }).waitFor();
      await leave("-34", 2);
      reads = 0;
      await tabs.getByRole("link", { name: "Sarjat" }).click();
      await badge(page, "−34 kg, 2 kilpailijaa, vähän kilpailijoita").waitFor();
      // Once, or twice in the development build, which runs effects twice.
      assert.ok(reads > 0);
    });
  });

  it("AC-REG-118: someone who doesn't see the entries gets the numbers without links", async () => {
    await signedIn("Sanna Lehtinen", {}, async (page) => {
      const lahti = "0193a5c0-0000-7000-8000-000000000201";
      await page.goto(`${origin}/hallinta/kilpailut/${lahti}/sarjat`, { waitUntil: "networkidle" });
      const list = page.getByRole("list", { name: "Sarjat kilpailujärjestyksessä" });
      await list
        .getByText(/, \d+ kilpailijaa/)
        .first()
        .waitFor();
      assert.equal(await list.getByRole("link").count(), 0);
    });
  });

  it("AC-REG-120: empty classes can be removed, and one that got an entry meanwhile stays", async () => {
    await leave("-34", 0);
    await leave("-30", 1);
    await query(
      "UPDATE entries SET status = 'withdrawn' WHERE category_id = $1 AND weight_class = '-30'",
      [p11],
    );
    await signedIn("Leena Virtanen", {}, async (page) => {
      await page.goto(tab, { waitUntil: "networkidle" });
      const open = page.getByRole("button", { name: "Muokkaa sarjaa P11", exact: true });
      await open.press("Enter");
      const form = page.getByRole("form", { name: "Muokkaa sarjaa P11" });
      const remove = (weight) =>
        form.getByRole("button", { name: `Poista painoluokka ${weight}`, exact: true });
      await form.getByText("Vain peruttuja tai poistettuja ilmoittautumisia: −30.").waitFor();
      assert.equal(await remove("−30").count(), 0);
      assert.equal(await remove("−38").count(), 0);

      const capacity = form.getByRole("textbox", { name: /Kapasiteetti/ });
      await capacity.fill("40");
      await remove("−34").press("Enter");
      await leave("-34", 1);
      await form.getByRole("button", { name: "Tallenna sarja" }).press("Enter");
      await form
        .getByRole("alert")
        .getByText(/ehti painoluokkaan −34/)
        .waitFor();
      const item = form
        .getByRole("list", { name: "Sarjan painoluokat" })
        .getByRole("listitem")
        .filter({ hasText: "−34" });
      await item.getByText("Lukittu").waitFor();
      assert.equal(await item.getByText("1 ilmoittautunut").count(), 1);
      assert.equal(await remove("−34").count(), 0);
      assert.equal(await capacity.inputValue(), "40");

      await leave("-34", 0);
      const stored = () =>
        query("SELECT id, weight_class, status FROM entries WHERE category_id = $1 ORDER BY id", [
          p11,
        ]).then(({ rows }) => rows);
      const before = await stored();
      await page.reload({ waitUntil: "networkidle" });
      await open.press("Enter");
      await remove("−34").press("Enter");
      await form.getByRole("button", { name: "Tallenna sarja" }).press("Enter");
      await page.getByRole("status").getByText("Tallennettu").waitFor();
      // Only a withdrawn entry: none registered.
      await badge(page, "−30 kg, ei kilpailijoita").waitFor();
      assert.equal(await tile(page, "−34").count(), 0);
      assert.deepEqual(await stored(), before);
    });
  });
});

describe("competition staff", () => {
  const espoo = "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000205/henkilosto";
  const role = (page, name) => page.getByRole("region", { name, exact: true });

  /** Searches for a person in the open dialog and chooses the one result. */
  async function pick(page, text, name) {
    const dialog = page.getByRole("dialog", { name: "Lisää henkilö henkilöstöön" });
    await dialog.getByLabel("Hae nimellä tai sähköpostiosoitteella").fill(text);
    await dialog.getByRole("radio", { name }).check({ force: true });
    return dialog;
  }

  it("AC-CMP-017: an Administrator gives a draft a manager and the primary contact", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Toukokuun Judo 2027");
      await page.goto(page.url().replace(/#.*$/, "") + "/henkilosto", { waitUntil: "networkidle" });
      const managers = role(page, "Kilpailunjohtajat");
      await managers.getByText("Kaisa Nieminen").waitFor();
      assert.equal(
        await managers.getByText("Ensisijainen yhteyshenkilö", { exact: true }).count(),
        0,
      );
      await managers.getByRole("button", { name: /^Poista Kaisa Nieminen/ }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Poista" }).click();
      await page.getByText("Kilpailulla ei ole kilpailunjohtajaa").waitFor();

      await page.getByRole("button", { name: "Lisää kilpailunjohtaja" }).first().press("Enter");
      const dialog = await pick(page, "Virtanen", "Leena Virtanen");
      await dialog.getByRole("button", { name: /^Lisää kilpailunjohtajaksi$/ }).click();
      await managers.getByText("Leena Virtanen").waitFor();
      await page.getByText("Kilpailulla ei ole kilpailunjohtajaa").waitFor({ state: "hidden" });
      await page
        .getByRole("status")
        .getByText("Leena Virtanen lisätty: kilpailunjohtaja")
        .waitFor();
      // The warning's button is gone: the focus is on the managers' section.
      await page.waitForFunction(
        () => document.activeElement?.getAttribute("data-role") === "competition_manager",
      );

      await managers.getByRole("button", { name: /ensisijaiseksi yhteyshenkilöksi/ }).click();
      await managers.getByText("Ensisijainen yhteyshenkilö", { exact: true }).waitFor();

      await managers.getByRole("button", { name: /^Poista Leena Virtanen/ }).click();
      await page
        .getByRole("alertdialog")
        .getByText(/ei ole sen jälkeen ensisijaista/)
        .waitFor();
      await page.getByRole("alertdialog").getByRole("button", { name: "Poista" }).click();
      await page.getByText("Kilpailulla ei ole kilpailunjohtajaa").waitFor();
    });
  });

  it("AC-CMP-017: a Competition Manager gives the other roles, not a manager's", async () => {
    await signedIn("Leena Virtanen", {}, async (page) => {
      await page.goto(origin + espoo, { waitUntil: "networkidle" });
      await role(page, "Kilpailuvastaavat").getByText("Heidi Laine").waitFor();
      assert.equal(await role(page, "Kilpailunjohtajat").getByRole("button").count(), 0);

      await page.getByRole("button", { name: "Lisää JudoShiai-operaattori" }).press("Enter");
      const dialog = page.getByRole("dialog", { name: "Lisää henkilö henkilöstöön" });
      await dialog.waitFor();
      assert.deepEqual(await dialog.getByLabel("Rooli").locator("option").allTextContents(), [
        "Kilpailuvastaava",
        "JudoShiai-operaattori",
        "Videovastaava",
      ]);
      await pick(page, "Honkanen", "Petri Honkanen");
      await dialog.getByRole("button", { name: /^Lisää JudoShiai-operaattoriksi$/ }).click();
      const operators = role(page, "JudoShiai-operaattorit");
      await operators.getByText("Petri Honkanen").waitFor();
      await operators.getByRole("button", { name: /^Poista Petri Honkanen/ }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Poista" }).click();
      await operators.getByText("Ei ketään.").waitFor();
      await page.waitForFunction(
        () => document.activeElement?.getAttribute("data-role") === "judoshiai_operator",
      );
    });
  });

  it("someone who may not assign sees the list without buttons", async () => {
    await signedIn("Heidi Laine", {}, async (page) => {
      await page.goto(origin + espoo, { waitUntil: "networkidle" });
      await role(page, "Kilpailunjohtajat").getByText("Leena Virtanen").waitFor();
      assert.equal(await page.getByRole("main").getByRole("button").count(), 0);
    });
  });

  it("AC-UI-006: the staff fit at 320 px, text at 200 %", async () => {
    const context = { viewport: { width: 320, height: 844 } };
    await signedIn("Kaisa Nieminen", { context, text: 200 }, async (page) => {
      await page.goto(origin + espoo, { waitUntil: "networkidle" });
      await role(page, "Kilpailuvastaavat").getByText("Heidi Laine").waitFor();
      assert.deepEqual(await manageProblems(page), []);
      await page.getByRole("button", { name: "Lisää videovastaava" }).click();
      await page.getByRole("dialog").waitFor();
      // The page behind the dialog is covered, so only what leaves the screen counts.
      const outside = (await manageProblems(page)).filter((problem) =>
        /reaches outside|scrolls sideways/.test(problem),
      );
      assert.deepEqual(outside, []);
    });
  });
});

describe("competition status", () => {
  // These competitions are in the past (the stack's clock is 22.11.2026), so they never join
  // the upcoming list that the calendar tests count.
  const past = {
    opens: ["1.8.2026", "0.00"],
    closes: ["20.9.2026", "23.59"],
    changes: ["25.9.2026", "23.59"],
  };

  it("AC-CMP-013, AC-CMP-014: a complete draft is published, then cancelled with a reason", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Kesäkuun Judo 2026", "1.10.2026");
      const status = page.getByRole("region", { name: "Luonnos", exact: true });
      const publish = status.getByRole("button", { name: "Julkaise kilpailu" });
      assert.equal(await publish.isDisabled(), true);
      await status.getByText("Täydennä puuttuvat kohdat").waitFor();

      await completeSetup(page, past);
      assert.equal(await publish.isEnabled(), true);
      await publish.press("Enter");
      const dialog = page.getByRole("alertdialog", {
        name: "Julkaistaanko Espoon Kesäkuun Judo 2026?",
      });
      await dialog.getByText("Julkaistu kilpailu ei voi palata luonnokseksi.").waitFor();
      await dialog.getByRole("button", { name: "Julkaise", exact: true }).click();
      const published = page.getByRole("region", { name: "Julkaistu", exact: true });
      await published.waitFor();
      await page.waitForFunction(() => document.activeElement?.tagName === "SECTION");
      await page.locator("[data-surface=navy]").getByText("Julkaistu", { exact: true }).waitFor();
      // A published competition has no Publish button, and can be completed after its last day.
      assert.equal(await published.getByRole("button", { name: "Julkaise kilpailu" }).count(), 0);
      await published.getByRole("button", { name: "Merkitse päättyneeksi" }).waitFor();

      // Cancelling needs the reason in Finnish and the name typed.
      await published.getByRole("button", { name: "Peru kilpailu" }).click();
      const cancel = page.getByRole("alertdialog", {
        name: "Perutaanko Espoon Kesäkuun Judo 2026?",
      });
      const confirm = cancel.getByRole("button", { name: "Peru kilpailu" });
      assert.equal(await confirm.isDisabled(), true);
      await cancel
        .getByLabel("Vahvista kirjoittamalla kilpailun nimi")
        .fill("Espoon Kesäkuun Judo 2026");
      await confirm.click();
      await cancel.getByText("Kirjoita syy suomeksi.").waitFor();
      await cancel.getByLabel("Syy suomeksi").fill("Kilpailupaikka ei ole käytettävissä.");
      await confirm.click();
      const cancelled = page.getByRole("region", { name: "Peruttu", exact: true });
      await cancelled.getByText("Kilpailupaikka ei ole käytettävissä.").waitFor();
      assert.equal(await cancelled.getByRole("button").count(), 0);
    });
  });

  it("AC-CMP-014: cancelling a draft sends nothing and needs no more than the reason", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Heinäkuun Judo 2026", "1.10.2026");
      await page.getByRole("button", { name: "Peru kilpailu" }).click();
      const cancel = page.getByRole("alertdialog");
      await cancel.getByText("Kukaan ei saa ilmoitusta.").waitFor();
      await cancel.getByLabel("Syy suomeksi").fill("Kilpailu siirtyy syksyyn.");
      await cancel
        .getByLabel("Vahvista kirjoittamalla kilpailun nimi")
        .fill("Espoon Heinäkuun Judo 2026");
      await cancel.getByRole("button", { name: "Peru kilpailu" }).click();
      await page.getByRole("region", { name: "Peruttu", exact: true }).waitFor();
    });
  });

  it("AC-CMP-015: a competition is completed on its last day", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Päättyvä Judo 2026", "21.11.2026");
      await completeSetup(page, {
        opens: ["1.10.2026", "0.00"],
        closes: ["19.11.2026", "23.59"],
        changes: ["20.11.2026", "23.59"],
      });
      await page.getByRole("button", { name: "Julkaise kilpailu" }).press("Enter");
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Julkaise", exact: true })
        .click();
      const live = page.getByRole("region", { name: "Julkaistu", exact: true });
      await live.getByText(/Kilpailu päättyi 21.11.2026/).waitFor();
      await live.getByRole("button", { name: "Merkitse päättyneeksi" }).press("Enter");
      const dialog = page.getByRole("alertdialog");
      await dialog.getByText("Päättämistä ei voi perua.").waitFor();
      await dialog.getByText(/päätetään automaattisesti 28.11.2026/).waitFor();
      await dialog.getByRole("button", { name: "Merkitse päättyneeksi" }).click();
      const done = page.getByRole("region", { name: "Päättynyt", exact: true });
      await done.waitFor();
      assert.equal(await done.getByRole("button").count(), 0);
    });
  });

  it("AC-API-002: a publish after someone else's is refused, and loading what is saved shows what is true", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Syyskuun Judo 2026", "1.10.2026");
      await completeSetup(page, past);
      const other = await page.context().newPage();
      await other.goto(page.url(), { waitUntil: "networkidle" });
      await other.getByRole("button", { name: "Julkaise kilpailu" }).press("Enter");
      await other
        .getByRole("alertdialog")
        .getByRole("button", { name: "Julkaise", exact: true })
        .click();
      await section(other, "Julkaistu").waitFor();

      // This page still shows the draft: publishing is refused as out of date, and loading what
      // is saved shows that the competition is published.
      await page.getByRole("button", { name: "Julkaise kilpailu" }).press("Enter");
      const dialog = page.getByRole("alertdialog");
      await dialog.getByRole("button", { name: "Julkaise", exact: true }).click();
      await dialog.getByText("Joku muu tallensi ensin").waitFor();
      await dialog.getByRole("button", { name: "Lataa tallennetut tiedot" }).click();
      await page.getByRole("region", { name: "Julkaistu", exact: true }).waitFor();
      assert.equal(await page.getByRole("alertdialog").count(), 0);
      // Why the question closed is said, and the focus is on the panel.
      await page
        .getByRole("status")
        .getByText("Kilpailun tiedot on päivitetty: Julkaistu")
        .waitFor();
      await page.waitForFunction(
        () =>
          document.activeElement?.id === "status-panel" ||
          document.activeElement?.getAttribute("aria-labelledby") === "status-heading",
      );
      // The next question starts without the old notice.
      await page.getByRole("button", { name: "Peru kilpailu" }).press("Enter");
      const next = page.getByRole("alertdialog");
      await next.getByRole("heading").waitFor();
      assert.equal(await next.getByText("Joku muu tallensi ensin").count(), 0);
      assert.equal(await next.getByText(/Tiedot on päivitetty/).count(), 0);
    });
  });

  it("AC-CMP-009: a draft's address follows its name; a published one's is edited and the old one redirects", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Lokakuun Judo 2026", "1.10.2026");
      const basics = section(page, "Perustiedot");
      await basics.getByLabel("Nimi").fill("Espoon Marraskuun Judo 2026");
      await save(basics);
      await basics.getByRole("status").getByText("Tallennettu").waitFor();
      await basics.getByText(/judokisa.fi\/kilpailut\/espoon-marraskuun-judo-2026/).waitFor();
      assert.equal(await basics.getByLabel("Osoite").count(), 0);
      const oldSlug = (
        await basics.getByText(/judokisa.fi\/kilpailut\/espoon-marraskuun-judo-2026/).innerText()
      )
        .trim()
        .split("/")
        .pop();

      await completeSetup(page, past);
      await page.getByRole("button", { name: "Julkaise kilpailu" }).press("Enter");
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Julkaise", exact: true })
        .click();
      await section(page, "Julkaistu").waitFor();

      // Published: the address is a field of its own.
      const fresh = section(page, "Perustiedot");
      const newSlug = `${oldSlug}-uusi`;
      await fresh.getByLabel("Osoite").fill(newSlug);
      await save(fresh);
      await fresh.getByRole("status").getByText("Tallennettu").waitFor();

      const response = await page.request.get(`${origin}/kilpailut/${oldSlug}`, {
        maxRedirects: 0,
      });
      assert.equal(response.status(), 308);
      assert.ok((response.headers()["location"] ?? "").endsWith(`/kilpailut/${newSlug}`));
    });
  });

  it("AC-CMP-013: a publish the API refuses as incomplete reads the checklist again", async () => {
    await signedIn("Kaisa Nieminen", {}, async (page) => {
      await newDraft(page, "Espoon Joulukuun Judo 2026", "1.10.2026");
      await completeSetup(page, past);
      // The API finds the setup incomplete (the page believed it was complete): the publish is
      // refused with 422 and the competition, read again, lists what is missing.
      let refused = false;
      await page.route("**/api/v1/competitions/*/publish", async (route) => {
        refused = true;
        await route.fulfill({
          status: 422,
          contentType: "application/problem+json",
          json: { status: 422, code: "publish_incomplete", errors: [] },
        });
      });
      await page.route("**/api/v1/manage/competitions/*", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        await route.fulfill({
          status: response.status(),
          headers: response.headers(),
          json: refused ? { ...body, setupChecklist: ["venue_name"] } : body,
        });
      });
      await page.getByRole("button", { name: "Julkaise kilpailu" }).press("Enter");
      const dialog = page.getByRole("alertdialog");
      await dialog.getByRole("button", { name: "Julkaise", exact: true }).click();
      await dialog.getByText(/Tiedot on päivitetty/).waitFor();
      await dialog.getByRole("button", { name: "Takaisin" }).click();
      await page
        .getByRole("region", { name: /kohta puuttuu/ })
        .getByRole("link", { name: "Kilpailupaikka" })
        .waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Julkaise kilpailu" }).isDisabled(),
        true,
      );
    });
  });

  it("only a Competition Manager or an Administrator is offered the actions", async () => {
    await signedIn("Heidi Laine", {}, async (page) => {
      await page.goto(origin + "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000205", {
        waitUntil: "networkidle",
      });
      const status = page.getByRole("region", { name: "Luonnos", exact: true });
      await status.waitFor();
      assert.equal(await status.getByRole("button").count(), 0);
    });
  });

  it("AC-UI-006: the status dialogs fit at 320 px, text at 200 %", async () => {
    const context = { viewport: { width: 320, height: 844 } };
    await signedIn("Leena Virtanen", { context, text: 200 }, async (page) => {
      await page.goto(origin + "/hallinta/kilpailut/0193a5c0-0000-7000-8000-000000000205", {
        waitUntil: "networkidle",
      });
      await page.getByRole("button", { name: "Peru kilpailu" }).click();
      await page.getByRole("alertdialog").waitFor();
      const outside = (await manageProblems(page)).filter((problem) =>
        /reaches outside|scrolls sideways/.test(problem),
      );
      assert.deepEqual(outside, []);
    });
  });
});
