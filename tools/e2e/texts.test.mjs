// The UI's texts reach the browser by language and by page (apps/web/src/i18n), checked in a real
// browser against the running local stack started with the sample data's "today" (README.md).
/* global fetch, AbortSignal, document, window -- Node.js 24 globals; the last two in the browser */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";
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
  // The development server bundles dependencies on first use and may then reload the page.
  const page = await browser.newPage();
  for (const path of ["/", "/omat", "/kirjaudu", "/yllapito"]) {
    await page.goto(origin + path, { waitUntil: "networkidle" });
  }
  await page.close();
});

after(async () => {
  await browser?.close();
});

/** A page, the text files that it has asked for, and what has gone wrong on it. */
async function withPage(run) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    const texts = [];
    const problems = [];
    page.on("request", (request) => {
      // "fi.json" or "fi.manage.json", in development as in a build, which adds a hash. With
      // "import", the development server answers with the file's address, not with its texts.
      const { pathname, search } = new URL(request.url());
      const name =
        !search.includes("import") && /\/(fi|en)(\.\w+)?(-[\w-]{8})?\.json$/.exec(pathname);
      if (name) texts.push(`${name[1]}${name[2] ?? ""}`);
    });
    // A missing text and a first render unlike the server's page are both logged as errors.
    page.on("console", (message) => {
      if (/MISSING_MESSAGE|hydrat/i.test(message.text())) problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    await run(page, { texts: () => [...new Set(texts)].sort() });
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
}

const open = (page, path) => page.goto(origin + path, { waitUntil: "networkidle" });
const heading = (page, name) => page.getByRole("heading", { level: 1, name });
const banner = (page) => page.getByRole("banner");
/** Marks the document, so that a later check can tell that no new one has been loaded. */
const mark = (page) => page.evaluate(() => (window.sameDocument = true));
const sameDocument = (page) => page.evaluate(() => window.sameDocument === true);

describe("the texts that a page loads", () => {
  it("are only the page's own language's base texts on a Finnish public page", async () => {
    for (const path of ["/", "/seurat", "/haku", "/kilpailut/turun-syysjudo-2026/tulokset"]) {
      await withPage(async (page, { texts }) => {
        await open(page, path);
        assert.deepEqual(texts(), ["fi"], path);
        // Neither the server's page nor a script holds another language's or group's texts.
        const scripts = await page.evaluate(() =>
          [...document.scripts].map((script) => script.textContent).join(""),
        );
        assert.ok(!scripts.includes("Siirry sisältöön"), path);
      });
    }
  });

  it("follow the language switch, without a missing text", async () => {
    await withPage(async (page, { texts }) => {
      await open(page, "/seurat");
      await mark(page);
      await banner(page)
        .getByRole("link", { name: /In English/ })
        .click();
      await heading(page, "Clubs").waitFor();
      assert.deepEqual(texts(), ["en", "fi"]);
      await banner(page)
        .getByRole("link", { name: /Suomeksi/ })
        .click();
      await heading(page, "Seurat").waitFor();
      assert.ok(await sameDocument(page), "the page changed in the browser");
    });
  });

  it("come with a management page that is moved to in the browser", async () => {
    await withPage(async (page, { texts }) => {
      await open(page, "/kirjaudu");
      await choosePersona(page, "Leena Virtanen");
      await page.waitForURL(origin + "/omat");
      await open(page, "/seurat");
      await mark(page);
      await banner(page).getByRole("link", { name: "Omat" }).click();
      await page.getByRole("link", { name: "Kaikki tehtävät" }).click();
      await page.waitForURL(origin + "/hallinta/kilpailut");
      await page.getByRole("main").getByRole("heading", { level: 1 }).waitFor();
      assert.ok(await sameDocument(page), "the page changed in the browser");
      assert.deepEqual(texts(), ["fi", "fi.manage"]);
      await banner(page)
        .getByRole("link", { name: /In English/ })
        .click();
      await page.waitForURL(origin + "/en/hallinta/kilpailut");
      await banner(page)
        .getByRole("link", { name: /Suomeksi/ })
        .waitFor();
      assert.deepEqual(texts(), ["en", "en.manage", "fi", "fi.manage"]);
    });
  });

  it("are asked for once when the page's data was fetched before the tap", async () => {
    await withPage(async (page) => {
      await open(page, "/kirjaudu");
      await choosePersona(page, "Leena Virtanen");
      await page.waitForURL(origin + "/omat");
      await open(page, "/seurat");
      await mark(page);
      const asked = [];
      page.on("request", (request) => asked.push(new URL(request.url())));
      const manageTexts = () =>
        asked.filter((url) => /\/fi\.manage(-[\w-]{8})?\.json$/.test(url.pathname)).length;

      const link = banner(page).getByRole("link", { name: "Omat" });
      const prefetched = page.waitForResponse((response) => response.url().includes("/omat.data"));
      await link.hover();
      await prefetched;
      assert.equal(manageTexts(), 0, "the texts come with the move, not with the early fetch");
      await link.click();
      await page.waitForURL(origin + "/omat");
      await page.waitForLoadState("networkidle");
      assert.equal(manageTexts(), 1);
      assert.ok(await sameDocument(page), "the page changed in the browser");
    });
  });

  it("come with an administration page that is moved to in the browser", async () => {
    await withPage(async (page, { texts }) => {
      await open(page, "/kirjaudu");
      await choosePersona(page, "Kaisa Nieminen");
      await page.waitForURL(origin + "/omat");
      await open(page, "/seurat");
      await mark(page);
      await banner(page)
        .getByRole("link", { name: /Ylläpito/ })
        .click();
      await heading(page, "Käyttäjät").waitFor();
      assert.ok(await sameDocument(page), "the page changed in the browser");
      assert.ok(texts().includes("fi.admin"));
    });
  });
});

describe("the first texts of a page fail to arrive", () => {
  /**
   * Opens a public page with its text file failing while `isFailing` says so, and waits until the
   * page has been taken over anyway. Returns how many times the document was loaded.
   */
  async function arriveWith(isFailing) {
    const context = await browser.newContext();
    context.setDefaultTimeout(30_000);
    try {
      const page = await context.newPage();
      let documents = 0;
      let failures = 0;
      page.on("request", (request) => {
        if (request.isNavigationRequest()) documents += 1;
      });
      await page.route(
        (url) => !url.search.includes("import") && /\/fi(-[\w-]{8})?\.json$/.test(url.pathname),
        async (route) => {
          if (!isFailing({ documents, failures })) return route.continue();
          failures += 1;
          await route.fulfill({ status: 404 });
        },
      );
      await page.goto(`${origin}/seurat`);
      // React marks the elements that it has taken over.
      await page.waitForFunction(() =>
        Object.keys(document.body).some((key) => key.startsWith("__react")),
      );
      await heading(page, "Seurat").waitFor();
      return documents;
    } finally {
      await context.close();
    }
  }

  it("loads the page again when the file is gone", async () => {
    assert.equal(await arriveWith(({ documents }) => documents === 1), 2);
  });

  it("loads the page again also on a later visit, after one that was left while failing", async () => {
    const context = await browser.newContext();
    context.setDefaultTimeout(30_000);
    try {
      const page = await context.newPage();
      let documents = 0;
      // The visit that is left fails throughout, the later one only on the page as it first came.
      let isFailing = () => true;
      page.on("request", (request) => {
        if (request.isNavigationRequest() && request.url().endsWith("/seurat")) documents += 1;
      });
      await page.route(
        (url) => !url.search.includes("import") && /\/fi(-[\w-]{8})?\.json$/.test(url.pathname),
        (route) => (isFailing() ? route.fulfill({ status: 404 }) : route.continue()),
      );
      const reloaded = page.waitForEvent("request", {
        predicate: (request) => request.isNavigationRequest() && documents === 2,
      });
      await page.goto(`${origin}/seurat`);
      await reloaded;
      // Away from the site's pages before any retry succeeds, and back some minutes later.
      await page.goto(`${origin}/favicon.svg`);
      await page.addInitScript(() => {
        const now = Date.now;
        Date.now = () => now() + 10 * 60_000;
      });
      documents = 0;
      isFailing = () => documents < 2;
      await page.goto(`${origin}/seurat`);
      await page.waitForFunction(() =>
        Object.keys(document.body).some((key) => key.startsWith("__react")),
      );
      assert.equal(documents, 2);
    } finally {
      await context.close();
    }
  });

  it("keeps trying, and loads the page again only once", async () => {
    // Fails well past the reload, as a network that stays bad for a while does.
    assert.equal(await arriveWith(({ documents, failures }) => documents < 2 || failures < 6), 2);
  });
});
