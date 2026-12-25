// AC-REC-011 (features/competitor-record.md) in the browser, against the running local stack:
// what is typed in Haku is in no address, with and without JavaScript, and Back and Forward work.
/* global window -- the browser's, inside page.waitForFunction */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";
import { localEnv, port } from "../dev/lib.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const LABEL = "Hae kilpailuja ja kilpailijoita";
const AINO = "/kilpailijat/0193a5c0-0000-7000-8000-000000004004";

let browser;

before(async () => {
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
});

/** Haku in a fresh context. `addresses` collects every address the browser asked for. */
async function withHaku(options, run) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    const addresses = [];
    page.on("request", (request) => addresses.push(request.url()));
    await page.goto(`${origin}/haku`, { waitUntil: "networkidle" });
    await run(page, addresses);
  } finally {
    await context.close();
  }
}

async function search(page, text) {
  await page.getByRole("searchbox", { name: LABEL }).fill(text);
  await page.keyboard.press("Enter");
}

const aino = (page) => page.getByRole("link", { name: "Aino Koskinen", exact: true });
const searchbox = (page) => page.getByRole("searchbox", { name: LABEL });
const lahti = (page) => page.getByRole("link", { name: /Lahden Marraskuun Judo 2026/ });

/** Neither the page's address nor any request's has a word of the searches. */
function assertNotInAddresses(page, addresses) {
  for (const address of [page.url(), ...addresses]) {
    assert.doesNotMatch(decodeURIComponent(address), /koski|lahti|[?&]q=/i, address);
  }
}

describe("AC-REC-011 — Searching for a competitor in Haku", () => {
  it("AC-REC-011: finds a competitor with club and link, and keeps the text out of addresses", async () => {
    await withHaku({}, async (page, addresses) => {
      await search(page, "koski ai");
      await aino(page).waitFor();
      assert.equal(await aino(page).getAttribute("href"), AINO);
      await page.getByText("Seinäjoen JS").first().waitFor();
      await page.getByText("Ei kilpailuja haulla ”koski ai”.").waitFor();

      // The link opens the competitor's page, and Back returns to the results.
      await aino(page).click();
      await page.getByRole("heading", { level: 1, name: "Aino Koskinen" }).waitFor();
      await page.goBack();
      await aino(page).waitFor();
      assert.ok(addresses.some((address) => address.endsWith("/api/v1/competitors/search")));
      assertNotInAddresses(page, addresses);
    });
  });

  it("AC-REC-011: Back, Forward and a reload show the searches again", async () => {
    await withHaku({}, async (page, addresses) => {
      await search(page, "koski ai");
      await aino(page).waitFor();
      await search(page, "Lahti");
      await lahti(page).waitFor();

      await page.goBack();
      await aino(page).waitFor();
      assert.equal(await searchbox(page).inputValue(), "koski ai");
      await page.goForward();
      await lahti(page).waitFor();
      assert.equal(await searchbox(page).inputValue(), "Lahti");
      await page.reload({ waitUntil: "networkidle" });
      await lahti(page).waitFor();

      // Another page and back again.
      await page.getByRole("link", { name: "Kilpailut", exact: true }).first().click();
      await page.waitForFunction(() => window.location.pathname === "/");
      await page.goBack();
      await lahti(page).waitFor();
      assertNotInAddresses(page, addresses);
    });
  });

  it("AC-REC-011: works without JavaScript, with the text in the posted form only", async () => {
    await withHaku({ javaScriptEnabled: false }, async (page, addresses) => {
      await search(page, "koski ai");
      await aino(page).waitFor();
      assert.equal(await searchbox(page).inputValue(), "koski ai");
      assertNotInAddresses(page, addresses);
    });
  });

  it("AC-REC-011: asks for 3 letters, and to narrow a search with more than 20", async () => {
    await withHaku({}, async (page) => {
      await search(page, "ai");
      await page.getByText("Kilpailijoiden hakuun tarvitaan vähintään 3 kirjainta.").waitFor();
      await search(page, "vil");
      await page.getByText("Tarkenna hakua").first().waitFor();
      assert.equal(await page.locator('a[href^="/kilpailijat/"]').count(), 20);
      await search(page, "xyzzy");
      await page.getByText("Ei kilpailijoita haulla ”xyzzy”.").waitFor();
    });
  });
});
