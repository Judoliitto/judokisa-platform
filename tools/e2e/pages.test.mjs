// AC-UI-004 and AC-UI-006 (design-system.md §8) for every public page of routes.mjs, and
// AC-PRV-008 (privacy-and-data.md §14) on the video page, against the running local stack: run `pnpm dev`, then `pnpm test:e2e`. CI's local-stack job does this.
/* global fetch, AbortSignal, document, window -- Node.js 24 globals; document in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
import {
  foreignHints,
  layoutProblems,
  scrollThrough,
  setTextSize,
  watchRequests,
} from "./checks.mjs";
import { knownProblems, publicRoutes } from "./routes.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const startTimeout = 180_000;

/**
 * The widths of AC-UI-006: the phone layout (ux-brief.md §3), and the narrowest width of
 * BR-UI-008 with text at 200 %.
 */
const sizes = [
  { width: 390, height: 844, text: 100 },
  { width: 320, height: 640, text: 200 },
];

let browser;

/** Loads a route, runs its steps and waits until its texts show. */
async function open(page, route) {
  const response = await page.goto(origin + route.path, { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200, `${route.path} answered`);
  await route.open?.(page);
  for (const text of route.shows) await page.getByText(text).first().waitFor();
}

/** A fresh browser context, closed after `run`. */
async function withContext(options, run) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(30_000);
  try {
    return await run(context);
  } finally {
    await context.close();
  }
}

before(async () => {
  const deadline = Date.now() + startTimeout;
  for (;;) {
    const status = await fetch(origin, { signal: AbortSignal.timeout(30_000) }).then(
      (response) => response.status,
      () => 0,
    );
    if (status === 200) break;
    if (Date.now() > deadline) {
      assert.fail(`${origin} does not answer. Start the local stack with "pnpm dev".`);
    }
    await sleep(1000);
  }
  browser = await chromium.launch();
  // The development server bundles dependencies on first use and may then reload the page,
  // so every page is visited once before anything is checked.
  await withContext({}, async (context) => {
    const page = await context.newPage();
    for (const route of publicRoutes) {
      await page.goto(origin + route.path, { waitUntil: "networkidle" });
    }
  });
});

after(async () => {
  await browser?.close();
});

describe("AC-UI-004: no third-party requests", () => {
  for (const route of publicRoutes) {
    it(route.path, async () => {
      await withContext({ serviceWorkers: "block" }, async (context) => {
        const foreign = await watchRequests(context, origin);
        const page = await context.newPage();
        await open(page, route);
        await scrollThrough(page);
        assert.deepEqual(foreign, [], "requests to other origins");
        assert.deepEqual(await foreignHints(page), [], "connection hints to other origins");
      });
    });
  }
});

describe("AC-UI-006: Finnish labels fit", () => {
  for (const route of publicRoutes.filter((r) => r.locale === "fi")) {
    for (const { width, height, text } of sizes) {
      it(`${route.path} at ${String(width)} px, text at ${String(text)} %`, async () => {
        await withContext({ viewport: { width, height } }, async (context) => {
          const page = await context.newPage();
          await setTextSize(page, text);
          await open(page, route);
          const known = new Set(knownProblems.filter((k) => k.text === text).map((k) => k.problem));
          const problems = await layoutProblems(page);
          assert.deepEqual(
            problems.filter((problem) => !known.has(problem)),
            [],
          );
        });
      });
    }
  }
});

describe("AC-PRV-008 — Video loads on click", () => {
  it("AC-PRV-008: Lahden Marraskuun Judo 2026 asks YouTube for tatami 1 only after the start", async () => {
    await withContext({ serviceWorkers: "block" }, async (context) => {
      // Foreign requests are recorded and aborted: nothing reaches YouTube, even after the click.
      const foreign = await watchRequests(context, origin);
      const page = await context.newPage();
      await open(page, {
        path: "/kilpailut/lahden-marraskuun-judo-2026/video",
        shows: ["Tatami 1"],
      });
      await scrollThrough(page);
      assert.deepEqual(foreign, [], "requests before the viewer starts the video");
      assert.equal(await page.locator("iframe").count(), 0, "no player before the start");

      await page.getByRole("button", { name: "Käynnistä tatamin 1 lähetys" }).click();
      const player = page.locator("iframe");
      await player.waitFor();
      assert.equal(
        await player.getAttribute("src"),
        "https://www.youtube-nocookie.com/embed/P2Rsiwl2RYE?autoplay=1",
      );
      await page.waitForFunction(() => document.activeElement?.tagName === "IFRAME");
      const deadline = Date.now() + 10_000;
      while (!foreign.some((url) => url.startsWith("https://www.youtube-nocookie.com/embed/"))) {
        if (Date.now() > deadline) assert.fail(`the player was not asked for: ${String(foreign)}`);
        await sleep(100);
      }
      assert.ok(
        foreign.every((url) => new URL(url).hostname === "www.youtube-nocookie.com"),
        `only the privacy-enhanced player is asked for: ${String(foreign)}`,
      );
    });
  });
});

describe("AC-CMP-004 — Tabs follow the content", () => {
  for (const { path, shows } of [
    { path: "/kilpailut/rovaniemen-joulujudo-2026/video", shows: "Sivua ei löytynyt" },
    { path: "/en/kilpailut/rovaniemen-joulujudo-2026/video", shows: "Page not found" },
  ]) {
    it(`AC-CMP-004: ${path} of a cancelled competition with a stream is not found`, async () => {
      await withContext({}, async (context) => {
        const page = await context.newPage();
        const response = await page.goto(origin + path, { waitUntil: "networkidle" });
        assert.equal(response?.status(), 404);
        await page.getByRole("heading", { name: shows }).waitFor();
        assert.equal(await page.getByRole("button", { name: /tatami/i }).count(), 0, "no player");
      });
    });
  }
});

describe("AC-REG-020 — Public competitor list", () => {
  it("AC-REG-020: counts of every category, competitors by category and weight, waitlisted unnamed", async () => {
    await withContext({ viewport: { width: 1440, height: 900 } }, async (context) => {
      const page = await context.newPage();
      await open(page, {
        path: "/kilpailut/pohjoisen-judokisat-2027/kilpailijat",
        shows: ["180 kilpailijaa", "6 jonossa. Jonossa olevien nimiä ei näytetä."],
      });
      const main = page.getByRole("main");
      const category = main.getByLabel("Sarja", { exact: true });
      const options = await category.locator("option").allInnerTexts();
      const counts = options
        .slice(1)
        .map((text) => Number(/\((\d+)(?:, jonossa \d+)?\)$/.exec(text)?.[1]));
      assert.equal(counts.length, 12, "every category");
      assert.equal(
        counts.reduce((sum, count) => sum + count, 0),
        180,
      );
      assert.match(options.find((text) => text.startsWith("T15 ")) ?? "", /, jonossa 1\)$/);

      const table = main.getByRole("table", { name: "Kilpailijat" });
      assert.equal(await table.getByRole("rowheader").count(), 180);
      const row = await table.getByRole("row", { name: /Kinnunen Noora/ }).innerText();
      // She has no grade in the sample data, which the table shows as a dash.
      for (const part of [/Oulun/, /–/, /\b(19|20)\d\d\b/, /N −63 kg/]) assert.match(row, part);
      const all = await table.innerText();
      assert.match(all, /\d\. kyu/, "grades");
      assert.match(all, /\d\. dan/, "grades");
      // Iida is on the T15 waiting list: counted, not named, and nobody's date of birth shows.
      assert.ok(!all.includes("Iida"), "no waitlisted name");
      assert.doesNotMatch(all, /\d{1,2}\.\d{1,2}\.\d{4}|@/, "no dates of birth or addresses");
    });
  });
});

// The one competition of level KV in the sample data (sample-data.md §8.2).
it("BR-REG-024: a level KV competition has the country as a column, FIN included", async () => {
  await withContext({ viewport: { width: 1440, height: 900 } }, async (context) => {
    const page = await context.newPage();
    await open(page, {
      path: "/kilpailut/aurajoen-judo-open-2027/kilpailijat",
      shows: ["11 kilpailijaa", "2 jonossa. Jonossa olevien nimiä ei näytetä."],
    });
    const table = page.getByRole("table", { name: "Kilpailijat" });
    await table.getByRole("columnheader", { name: /^Maa/ }).waitFor();
    const countries = await table.locator("tbody tr > :nth-child(2)").allInnerTexts();
    assert.deepEqual([...new Set(countries)].sort(), ["EST", "FIN", "NOR", "SWE"]);
    assert.equal(countries.filter((code) => code === "FIN").length, 8);
  });
});

describe("AC-REG-024 — Filtering and sorting the public competitor list", () => {
  const path = "/kilpailut/tampereen-talvijudo-2026/kilpailijat";
  const collator = new Intl.Collator("fi");

  it("AC-REG-024: filters by category and club, searches by name and sorts by club", async () => {
    await withContext({ viewport: { width: 1440, height: 900 } }, async (context) => {
      const page = await context.newPage();
      await open(page, { path, shows: ["Kilpailijat"] });
      const main = page.getByRole("main");
      const table = main.getByRole("table", { name: "Kilpailijat" });
      const rows = table.locator("tbody tr");
      const column = (index) =>
        table.locator(`tbody tr > :nth-child(${String(index)})`).allInnerTexts();
      const count = main.getByRole("status");
      const total = await rows.count();

      const category = main.getByLabel("Sarja", { exact: true });
      const t15 = category.locator("option", { hasText: /^T15 / });
      await category.selectOption(await t15.getAttribute("value"));
      await main.getByLabel("Seura", { exact: true }).selectOption("Tampereen Judo");
      const shown = await rows.count();
      assert.ok(shown > 0 && shown < total);
      assert.deepEqual([...new Set(await column(2))], ["Tampereen Judo"]);
      for (const text of await column(5)) assert.match(text, /^T15 /);
      await table.getByRole("row", { name: /Lindqvist Sofia/ }).waitFor();
      assert.ok((await count.innerText()).startsWith(`${String(shown)} / ${String(total)} `));

      await main.getByRole("button", { name: "Tyhjennä suodattimet" }).click();
      assert.equal(await rows.count(), total);
      const search = main.getByRole("searchbox", { name: "Hae nimellä" });
      await search.fill("lindqvist");
      const sofia = await table.getByRole("row", { name: /Lindqvist Sofia/ }).innerText();
      for (const part of ["Tampereen Judo", "2011", "T15 −48 kg"]) {
        assert.ok(sofia.includes(part), part);
      }

      await search.fill("");
      const heading = table.getByRole("columnheader", { name: /^Seura/ });
      for (const [direction, sign] of [
        ["ascending", 1],
        ["descending", -1],
      ]) {
        await heading.getByRole("button").click();
        assert.equal(await heading.getAttribute("aria-sort"), direction);
        const clubs = await column(2);
        assert.equal(clubs.length, total);
        assert.deepEqual(
          clubs,
          [...clubs].sort((a, b) => sign * collator.compare(a, b)),
        );
      }
    });
  });

  it("AC-REG-024: on a phone the filters and the order are behind one button", async () => {
    await withContext({ viewport: { width: 390, height: 844 } }, async (context) => {
      const page = await context.newPage();
      await open(page, { path, shows: ["Kilpailijat"] });
      const main = page.getByRole("main");
      const list = main.getByRole("list", { name: "Kilpailijat" });
      assert.equal(await main.getByLabel("Seura", { exact: true }).isVisible(), false);
      await main.getByRole("button", { name: "Suodata ja järjestä" }).click();
      await main.getByLabel("Seura", { exact: true }).selectOption("Tampereen Judo");
      await main.getByLabel("Järjestä").selectOption("name:descending");
      const items = await list.getByRole("listitem").allInnerTexts();
      assert.ok(items.length > 0);
      for (const item of items) assert.match(item, /Tampereen Judo/);
      const names = items.map((item) => item.split("\n")[0]);
      assert.deepEqual(
        names,
        [...names].sort((a, b) => collator.compare(b, a)),
      );
      await main.getByRole("button", { name: "Suodata ja järjestä (1)" }).waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      assert.deepEqual(await layoutProblems(page), []);
    });
  });
});

for (const { path, name, description } of [
  {
    path: "/kirjaudu",
    name: "Leena Virtanen",
    description: "Kilpailunjohtaja, Espoon Kevätjudo 2027",
  },
  {
    path: "/en/kirjaudu",
    name: "Leena Virtanen",
    description: "Competition Manager of Espoon Kevätjudo 2027",
  },
]) {
  it(`${path} describes each persona shortcut in its language`, async () => {
    await withContext({}, async (context) => {
      const page = await context.newPage();
      await page.goto(origin + path, { waitUntil: "networkidle" });
      const shortcut = page.getByRole("button", { name, exact: true, description });
      await shortcut.waitFor();
      assert.ok((await shortcut.innerText()).includes(description));
    });
  });
}

it("AC-ID-015: keyboard sign-in sets a script-inaccessible, auth-only cookie", async () => {
  await withContext({}, async (context) => {
    const page = await context.newPage();
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    const shortcut = page.getByRole("main").getByRole("button", { name: "Sanna Lehtinen" });
    await shortcut.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(origin + "/omat");
    const greeting = page.getByRole("heading", { name: "Hei Sanna" });
    await greeting.waitFor();
    assert.equal(await greeting.evaluate((node) => node === document.activeElement), true);
    const cookie = (await context.cookies()).find((item) => item.name === "__Secure-judokisa");
    assert.ok(cookie);
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.secure, true);
    assert.equal(cookie.sameSite, "Strict");
    assert.equal(cookie.path, "/api/v1/auth");
    await page.goto(origin + "/api/v1/auth/local/jwks");
    assert.equal(await page.evaluate(() => document.cookie.includes("__Secure-judokisa=")), false);
  });
});

it("AC-DEV-002: local sign-in with an existing email opens Omat in English", async () => {
  await withContext({}, async (context) => {
    const page = await context.newPage();
    await page.goto(origin + "/en/kirjaudu", { waitUntil: "networkidle" });
    await page.getByLabel("Email address").fill("sanna.lehtinen@example.com");
    await page.keyboard.press("Enter");
    await page.waitForURL(origin + "/en/omat");
    await page.getByRole("heading", { name: "Hi Sanna" }).waitFor();
  });
});

it("AC-ID-003: a child under 13 is sent to a guardian and can't sign up alone", async () => {
  await withContext({}, async (context) => {
    const page = await context.newPage();
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByLabel("Sähköpostiosoite").fill("eetu.lehtinen@example.com");
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Tervetuloa Judokisaan" }).waitFor();
    await page.getByLabel("Etunimi").fill("Eetu");
    await page.getByLabel("Sukunimi").fill("Lehtinen");
    await page.getByLabel("Syntymäaika (p.k.vvvv)").fill("14.3.2017");
    await page.getByLabel("Sukupuoli").selectOption("man");
    await page.getByRole("button", { name: "Jatka" }).click();
    await page.getByRole("heading", { name: "Pyydä huoltajaasi luomaan tunnuksesi" }).waitFor();
    assert.equal(
      await page.evaluate(() => document.activeElement?.tagName),
      "H1",
      "focus moves to the guidance",
    );
    assert.equal(
      (await context.cookies()).some((item) => item.name === "__Secure-judokisa"),
      false,
    );
  });
});

it("BR-ID-011: a date of birth is picked in the calendar with the keyboard", async () => {
  await withContext({}, async (context) => {
    const page = await context.newPage();
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByLabel("Sähköpostiosoite").fill("eetu.lehtinen@example.com");
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Tervetuloa Judokisaan" }).waitFor();
    await page.getByLabel("Etunimi").fill("Eetu");
    await page.getByLabel("Sukunimi").fill("Lehtinen");
    const birth = page.getByLabel("Syntymäaika (p.k.vvvv)");
    await birth.fill("1.3.2017");
    await birth.press("Tab");
    await page.keyboard.press("Enter");
    const calendar = page.getByRole("dialog", { name: "Syntymäaika (p.k.vvvv)" });
    await calendar.waitFor();
    assert.equal((await calendar.getByLabel("Vuosi", { exact: true }).inputValue()) !== "", true);
    // From the typed 1.3.: two weeks down and one day back.
    for (const key of ["ArrowDown", "ArrowDown", "ArrowLeft", "Enter"]) {
      await page.keyboard.press(key);
    }
    await calendar.waitFor({ state: "hidden" });
    assert.equal(await birth.inputValue(), "14.3.2017");
    // The picked date goes through the same exact-date age rule as a typed one (BR-ID-012).
    await page.getByLabel("Sukupuoli").selectOption("man");
    await page.getByRole("button", { name: "Jatka" }).click();
    await page.getByRole("heading", { name: "Pyydä huoltajaasi luomaan tunnuksesi" }).waitFor();
  });
});

it("BR-ID-011: the calendar is in English and reaches a birth year decades back", async () => {
  await withContext({}, async (context) => {
    const page = await context.newPage();
    await page.goto(origin + "/en/kirjaudu", { waitUntil: "networkidle" });
    await page.getByLabel("Email address").fill("sanna.korhonen@example.com");
    await page.keyboard.press("Enter");
    const birth = page.getByLabel("Date of birth (d.m.yyyy)");
    await page.getByRole("button", { name: "Choose the date in a calendar" }).click();
    const calendar = page.getByRole("dialog");
    await calendar.getByLabel("Year", { exact: true }).selectOption({ label: "1985" });
    await calendar.getByLabel("Month", { exact: true }).selectOption({ label: "June" });
    await calendar.getByRole("button", { name: /14 June 1985/ }).click();
    await calendar.waitFor({ state: "hidden" });
    assert.equal(await birth.inputValue(), "14.6.1985");
  });
});

it("AC-ID-011: Sami is asked for his missing date of birth before anything else", async () => {
  await withContext({}, async (context) => {
    const page = await context.newPage();
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await page.getByRole("main").getByRole("button", { name: "Sami Vuorinen" }).click();
    await page.getByRole("heading", { name: "Syntymäaika puuttuu" }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/syntymaaika");
    // Another page brings him back: nothing else is open to him until it is entered. The
    // old page stays on screen while the clubs page loads, so wait until the address has
    // left and come back before using the form (#183).
    const at = (pathname) => (url) => url.pathname === pathname;
    const left = page.waitForURL(at("/seurat"), { waitUntil: "commit" });
    await page.getByRole("link", { name: "Seurat" }).first().click();
    await left;
    await page.waitForURL(at("/syntymaaika"), { waitUntil: "commit" });
    await page.getByRole("heading", { name: "Syntymäaika puuttuu" }).waitFor();
    await page.getByRole("button", { name: "Tallenna" }).click();
    await page.getByText("Tämä tieto tarvitaan.").waitFor();
    // Signing out stays open to him.
    await page.getByRole("button", { name: "Kirjaudu ulos" }).click();
    await page.getByRole("main").getByRole("button", { name: "Sami Vuorinen" }).waitFor();
  });
});

it("#159: the calendar's last date follows the app's clock, not the browser's", async () => {
  await withContext({}, async (context) => {
    const page = await context.newPage();
    await page.goto(origin + "/en/kirjaudu", { waitUntil: "networkidle" });
    await page.getByLabel("Email address").fill("sanna.korhonen@example.com");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Choose the date in a calendar" }).click();
    const calendar = page.getByRole("dialog");
    // The stack's clock is 22.11.2026 (README); the browser's own date may be any other day.
    const years = calendar.getByLabel("Year", { exact: true });
    assert.equal(await years.locator("option").last().textContent(), "2026");
    await years.selectOption({ label: "2026" });
    await calendar.getByLabel("Month", { exact: true }).selectOption({ label: "November" });
    const day = (n) => calendar.getByRole("button", { name: new RegExp(`${n} November 2026`) });
    assert.equal(await day(22).isDisabled(), false);
    assert.equal(await day(23).isDisabled(), true);
  });
});

it("AC-ID-016: Mikko signs out on one device, then everywhere", async () => {
  await withContext({}, async (phone) => {
    await withContext({}, async (laptop) => {
      const first = await phone.newPage();
      const second = await laptop.newPage();
      async function signIn(page) {
        await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
        await page.getByRole("main").getByRole("button", { name: "Mikko Rantanen" }).click();
        await page.waitForURL(origin + "/omat");
        await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
        await page.getByText("Kirjautuneena Mikko Rantanen").waitFor();
      }
      await signIn(first);
      await signIn(second);
      await second.getByRole("button", { name: "Kirjaudu ulos", exact: true }).click();
      await second.getByRole("main").getByRole("button", { name: "Mikko Rantanen" }).waitFor();
      assert.equal(
        (await laptop.cookies()).some((item) => item.name === "__Secure-judokisa"),
        false,
      );
      await first.reload({ waitUntil: "networkidle" });
      await first.getByText("Kirjautuneena Mikko Rantanen").waitFor();
      await signIn(second);
      await second.getByRole("button", { name: "Kirjaudu ulos kaikilta laitteilta" }).click();
      await second.getByRole("main").getByRole("button", { name: "Mikko Rantanen" }).waitFor();
      const refresh = await phone.request.post(origin + "/api/v1/auth/refresh");
      assert.equal(refresh.status(), 401);
      await first.reload({ waitUntil: "networkidle" });
      await first.getByRole("main").getByRole("button", { name: "Mikko Rantanen" }).waitFor();
    });
  });
});

it("AC-DEV-002: switching persona from Jari to Sanna signs out and opens Iida's entry", async () => {
  const iidaEntry = "0193a5c0-0000-7000-8000-000000004700";
  await withContext({}, async (context) => {
    const page = await context.newPage();
    // The access token the page holds, read from its next /me call.
    async function signedInAs(firstName, step) {
      const me = page.waitForRequest((request) => request.url().endsWith("/api/v1/me"));
      await step();
      const token = (await me).headers()["authorization"];
      await page.waitForURL(origin + "/omat");
      await page.getByRole("heading", { name: `Hei ${firstName}` }).waitFor();
      return token;
    }
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    const jari = await signedInAs("Jari", () =>
      page.getByRole("main").getByRole("button", { name: "Jari Mäkelä" }).click(),
    );
    const entry = (token) =>
      context.request.get(`${origin}/api/v1/entries/${iidaEntry}`, {
        headers: { authorization: token },
      });
    assert.equal((await entry(jari)).status(), 404);

    await page.getByRole("link", { name: "Kirjautuminen" }).click();
    await page.getByRole("heading", { name: "Vaihda testikäyttäjää" }).waitFor();
    const sanna = await signedInAs("Sanna", () =>
      page.getByRole("main").getByRole("button", { name: "Sanna Lehtinen" }).click(),
    );
    assert.equal((await entry(sanna)).status(), 200);
    // Jari's session ended with the switch.
    assert.equal((await entry(jari)).status(), 401);
  });
});
