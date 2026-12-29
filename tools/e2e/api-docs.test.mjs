// The API documentation page (features/open-api.md §5, slice 8f; AC-API-022 to AC-API-028) in a
// real browser, against the running local stack: run `pnpm dev`, then `pnpm test:e2e`.
/* global fetch, AbortSignal, structuredClone, window, document, localStorage, sessionStorage -- Node.js 24 globals; the rest in the browser */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { appKeyHash, newAppKey } from "../../apps/api/src/app-keys/key.ts";
import { insertPilotCredential } from "../../apps/api/src/app-keys/repository.ts";
import { createPool } from "../../packages/db/src/pool.ts";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { signedInAs } from "./admin.mjs";
import { foreignHints, scrollThrough, watchRequests } from "./checks.mjs";

const axePath = createRequire(import.meta.url).resolve("axe-core");
const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const web = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };
const DESCRIPTION = "/api/v1/openapi.json";

let browser;

async function withPage(viewport, run) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block" });
  context.setDefaultTimeout(20_000);
  try {
    return await run(await context.newPage(), context);
  } finally {
    await context.close();
  }
}

/** The viewer is there when the first group's operation is. */
const shown = (page) =>
  page
    .getByRole("heading", { name: "List and search clubs" })
    .first()
    .waitFor({ state: "attached" });

/** Opens the documentation at an operation, e.g. "clubs/GET/clubs". */
async function openAt(page, operation) {
  await page.goto(`${origin}/api-docs#tag/${operation}`);
  // The viewer draws the operations as they come into view, the one in the address first.
  await page.locator(`[id$="tag/${operation}"]`).waitFor();
}

/** Opens the viewer's request window of an operation. */
async function openRequest(page, name) {
  await page.getByRole("button", { name }).first().click();
  const dialog = page.getByRole("dialog", { name: "API Client" });
  await dialog.waitFor();
  return dialog;
}

/** The key comes first in the request window; the other values follow it. */
const keyField = (dialog) => dialog.getByRole("textbox", { name: "Value" }).first();

/** Sends the open request and waits for its answer. */
async function send(page, dialog, path) {
  const [response] = await Promise.all([
    page.waitForResponse((candidate) => new URL(candidate.url()).pathname === path),
    dialog.getByRole("button", { name: /^Send (get|post) request/ }).click(),
  ]);
  return response;
}

/** The method and path of every operation in the viewer's menu, with all groups open. */
async function listedOperations(page) {
  const menu = page.getByRole("complementary", { name: /^Sidebar/ });
  for (;;) {
    const closed = menu.getByRole("button", { name: /^Open Group/ });
    if ((await closed.count()) === 0) break;
    await closed.first().click();
  }
  const links = await menu
    .getByRole("link")
    .evaluateAll((all) => all.map((link) => link.getAttribute("href") ?? ""));
  return links
    .map((href) => /^#tag\/[^/]+\/([A-Z]+)(\/.+)$/.exec(decodeURIComponent(href)))
    .filter(Boolean)
    .map(([, method, path]) => `${method} ${path}`)
    .sort();
}

const operationsOf = (description) =>
  Object.entries(description.paths)
    .flatMap(([path, item]) =>
      Object.keys(item)
        .filter((key) => ["get", "post", "put", "patch", "delete"].includes(key))
        .map((method) => `${method.toUpperCase()} ${path}`),
    )
    .sort();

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
  // The development server bundles the viewer on first use and may then reload the page.
  await withPage(web, async (page) => {
    page.setDefaultTimeout(60_000);
    await page.goto(origin + "/api-docs", { waitUntil: "networkidle" });
    await shown(page);
  });
});

after(async () => {
  await browser?.close();
});

describe("AC-API-022 — The documentation shows what the API offers", () => {
  it("AC-API-022: lists the operations of the description, also one that is added later", async () => {
    const description = await (await fetch(origin + DESCRIPTION)).json();
    await withPage(web, async (page) => {
      await page.goto(origin + "/api-docs");
      await shown(page);
      assert.deepEqual(await listedOperations(page), operationsOf(description));
      const link = page.getByRole("link", { name: "OpenAPI-kuvaus (JSON)" });
      assert.equal(await link.getAttribute("href"), DESCRIPTION);
      await link.click();
      await page.waitForURL(origin + DESCRIPTION);

      const later = structuredClone(description);
      later.paths["/later"] = {
        get: { ...later.paths["/clubs"].get, operationId: "later", summary: "Added later" },
      };
      await page.route(`**${DESCRIPTION}`, (route) => route.fulfill({ json: later }));
      await page.goto(origin + "/api-docs");
      await shown(page);
      assert.deepEqual(await listedOperations(page), operationsOf(later));
    });
  });
});

describe("AC-API-023 — The footer leads to the documentation", () => {
  for (const { from, name, to } of [
    { from: "/", name: "API-dokumentaatio", to: "/api-docs" },
    { from: "/en", name: "API documentation", to: "/en/api-docs" },
  ]) {
    it(`AC-API-023: from ${from} to ${to}`, async () => {
      await withPage(web, async (page) => {
        await page.goto(origin + from, { waitUntil: "networkidle" });
        await page.getByRole("contentinfo").getByRole("link", { name }).click();
        await page.waitForURL((url) => url.pathname === to);
        await page.getByRole("heading", { level: 1, name }).waitFor();
        await shown(page);
      });
    });
  }
});

describe("AC-API-024 — A visitor tries a request", () => {
  it("AC-API-024: a signed-in user's request goes to this site's API without the sign-in", async () => {
    await signedInAs(browser, "Sanna Lehtinen", web, async (page) => {
      // Within the app, so that she stays signed in without a reload.
      await page.getByRole("contentinfo").getByRole("link", { name: "API-dokumentaatio" }).click();
      await shown(page);
      const dialog = await openRequest(page, /Test Request.*\/clubs\)/);
      const response = await send(page, dialog, "/api/v1/clubs");
      assert.equal(response.status(), 200);
      assert.equal(new URL(response.url()).origin, origin);
      const headers = await response.request().allHeaders();
      assert.equal(headers.authorization, undefined, "no sign-in token");
      assert.equal(headers.cookie, undefined, "no cookie");
      const [club] = (await response.json()).items;
      await dialog.getByText(club.name).first().waitFor();

      // The description names a production server too; the page doesn't offer it.
      const text = await page.locator("body").innerText();
      assert.ok(text.includes(`${origin}/api/v1`));
      assert.ok(!text.includes("https://judokisa.fi"), "no other server");
    });
  });
});

describe("AC-API-025 — A key stays in the page", () => {
  const key = newAppKey();
  const id = randomUUID();
  let db;

  before(async () => {
    db = createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);
    // `pnpm app-key` doesn't run in CI. This key works in the local database only, until `after`.
    const credential = {
      id,
      label: "tester-9999",
      secretHash: appKeyHash(key),
      expiresAt: new Date("2100-01-01T00:00:00Z"),
    };
    await insertPilotCredential(db, credential, new Date());
  });
  after(async () => {
    await db?.query("DELETE FROM app_requests WHERE app_credential_id = $1", [id]);
    await db?.query("DELETE FROM app_credentials WHERE id = $1", [id]);
    await db?.end();
  });

  it("AC-API-025: the key is sent in its header, stored nowhere and gone after a reload", async () => {
    await withPage(web, async (page, context) => {
      const addresses = [];
      page.on("request", (request) => addresses.push(request.url()));
      const search = "competitor-record/POST/competitors/search";
      await openAt(page, search);
      const button = /Test Request.*\/competitors\/search\)/;
      const dialog = await openRequest(page, button);
      const field = keyField(dialog);
      await field.fill(key);
      const response = await send(page, dialog, "/api/v1/competitors/search");
      assert.equal(response.status(), 200);
      assert.equal((await response.request().allHeaders())["judokisa-app-key"], key);
      await dialog.getByText("Koskinen").first().waitFor();

      // Long enough for the viewer to save what it saves.
      await sleep(1500);
      const stored = await page.evaluate(async () => {
        const found = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
        for (const { name } of await window.indexedDB.databases()) {
          const open = window.indexedDB.open(name);
          await new Promise((resolve, reject) => {
            open.onsuccess = resolve;
            open.onerror = reject;
          });
          for (const store of open.result.objectStoreNames) {
            const all = open.result.transaction(store).objectStore(store).getAll();
            await new Promise((resolve, reject) => {
              all.onsuccess = resolve;
              all.onerror = reject;
            });
            found.push(JSON.stringify(all.result));
          }
          open.result.close();
        }
        found.push(JSON.stringify(window.history.state), document.cookie);
        return found.join("\n");
      });
      assert.ok(!stored.includes(key), "not in the browser's storage");
      assert.ok(!JSON.stringify(await context.cookies()).includes(key), "not in a cookie");
      assert.ok(![...addresses, page.url()].some((url) => url.includes(key)), "not in an address");

      await page.reload();
      const again = await openRequest(page, button);
      assert.equal(await keyField(again).inputValue(), "");
    });
  });
});

describe("AC-API-026 — The documentation contacts nobody else", () => {
  it("AC-API-026: every request goes to the site's own origin", async () => {
    await withPage(web, async (page, context) => {
      const foreign = await watchRequests(context, origin);
      await openAt(page, "clubs/GET/clubs");
      await scrollThrough(page);
      const dialog = await openRequest(page, /Test Request.*\/clubs\)/);
      await send(page, dialog, "/api/v1/clubs");
      await page.waitForLoadState("networkidle");
      assert.deepEqual(foreign, []);
      assert.deepEqual(await foreignHints(page), []);
    });
  });

  it("AC-API-026: the front page doesn't load the viewer", async () => {
    await withPage(web, async (page) => {
      const viewer = [];
      page.on("request", (request) => {
        if (/scalar|ApiViewer/i.test(request.url())) viewer.push(request.url());
      });
      await page.goto(origin + "/", { waitUntil: "networkidle" });
      assert.deepEqual(viewer, []);
      // The same pattern does find it on the documentation page.
      await page.goto(origin + "/api-docs");
      await shown(page);
      assert.notEqual(viewer.length, 0);
    });
  });
});

describe("AC-API-027 — The description can't be loaded", () => {
  it("AC-API-027: tells it in Finnish, and shows the operations when it is tried again", async () => {
    await withPage(phone, async (page) => {
      await page.route(`**${DESCRIPTION}`, (route) => route.fulfill({ status: 503, json: {} }));
      await page.goto(origin + "/api-docs");
      await page.getByText("Dokumentaatiota ei voi näyttää juuri nyt").waitFor();
      await page.unroute(`**${DESCRIPTION}`);
      await page.getByRole("button", { name: "Yritä uudelleen" }).click();
      await shown(page);
      const focused = await page.evaluate(() => document.activeElement?.tagName);
      assert.equal(focused, "H1", "the focus isn't lost with the button");
    });
  });
});

describe("AC-API-028 — The documentation is accessible", () => {
  const violations = async (page) => {
    await page.addScriptTag({ path: axePath });
    return page.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      });
      return result.violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.target.join(" ")}`);
    });
  };

  for (const viewport of [phone, web]) {
    it(`AC-API-028: automated checks pass at ${String(viewport.width)} px`, async () => {
      await withPage(viewport, async (page) => {
        await openAt(page, "clubs/GET/clubs");
        await sleep(500);
        assert.deepEqual(await violations(page), [], "an operation");
        const english = page.locator('[lang="en"]', { hasText: "List and search clubs" });
        assert.notEqual(await english.count(), 0, "the viewer is marked as English");
        assert.equal(await page.locator("html").getAttribute("lang"), "fi");
        const dialog = await openRequest(page, /Test Request.*\/clubs\)/);
        await send(page, dialog, "/api/v1/clubs");
        await sleep(500);
        assert.deepEqual(await violations(page), [], "a request and its answer");
      });
    });
  }

  it("AC-API-028: the keyboard opens an operation, sends a request and leaves the viewer", async () => {
    await withPage(web, async (page) => {
      await page.goto(origin + "/api-docs");
      await shown(page);
      /** Presses Tab until the focus is on an element that `matches` (text or accessible name). */
      const tabTo = async (matches, limit = 80) => {
        for (let i = 0; i < limit; i += 1) {
          await page.keyboard.press("Tab");
          const label = await page.evaluate(() => {
            const element = document.activeElement?.closest("a, button");
            return `${element?.getAttribute("aria-label") ?? ""} ${element?.textContent ?? ""}`;
          });
          if (matches.test(label)) return;
        }
        assert.fail(`Tab never reached ${String(matches)}`);
      };
      await tabTo(/List and search clubs/);
      await page.keyboard.press("Enter");
      await page.waitForURL(/#tag\/clubs\/GET\/clubs$/);
      await tabTo(/Test Request.*\/clubs\)/);
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "API Client" });
      await dialog.waitFor();
      await tabTo(/Send get request/);
      const [response] = await Promise.all([
        page.waitForResponse((candidate) => candidate.url().includes("/api/v1/clubs")),
        page.keyboard.press("Enter"),
      ]);
      assert.equal(response.status(), 200);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await tabTo(/^\s*API-dokumentaatio$/, 300);
    });
  });
});
