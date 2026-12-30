// The checks of checks.mjs against small broken pages, so that a check that has stopped
// finding anything doesn't pass unnoticed. Needs a browser, not the local stack.
/* global document, getComputedStyle */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";
import { foreignHints, layoutProblems, setTextSize, watchRequests } from "./checks.mjs";

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

/** Runs `check` on a 390 px wide page with the given body. */
async function onPage(body, check) {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  try {
    const page = await context.newPage();
    await page.setContent(`<!doctype html><html lang="fi"><body>${body}</body></html>`);
    return await check(page);
  } finally {
    await context.close();
  }
}

const problems = (body) => onPage(body, layoutProblems);
const long = "Ilmoittautumisaikaonpäättynytkokonaan".repeat(3);

describe("the layout check", () => {
  it("passes a page where everything fits", async () => {
    assert.deepEqual(await problems("<h1>Kilpailut</h1><button>Ilmoittaudu</button>"), []);
  });

  it("leaves out text for screen readers only", async () => {
    const hidden = "position:absolute;width:1px;height:1px;overflow:hidden;white-space:nowrap";
    assert.deepEqual(
      await problems(
        `<a href="#main" style="${hidden};clip-path:inset(50%);padding:12px">Siirry sisältöön</a>` +
          `<span style="${hidden}">Vaihda kieli</span><p>Judokisa</p>`,
      ),
      [],
    );
  });

  it("leaves out a ready-made viewer's texts, but not a page that it widens", async () => {
    const cut = "width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis";
    const viewer = (style) =>
      `<div data-third-party><button style="${style}">The request was not accepted</button></div>`;
    assert.deepEqual(await problems(viewer(cut)), []);
    assert.match((await problems(viewer("width:600px"))).join(), /scrolls sideways/);
  });

  it("leaves room for text to scroll behind a sticky task action bar", async () => {
    assert.deepEqual(
      await problems(
        `<p>Ilmoittautuminen</p><div data-action-bar style="position:sticky;bottom:0;margin-top:-30px"><button>Ilmoittaudu</button></div>`,
      ),
      [],
    );
  });

  const broken = {
    "a truncated label": [
      `<button style="width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Ilmoittaudu kilpailuun</button>`,
      /cut off at the side/,
    ],
    "a label wider than its button": [
      `<button style="width:60px;white-space:nowrap">Ilmoittaudu kilpailuun</button>`,
      /overflows its button/,
    ],
    "a heading wider than the page": [`<h1>${long}</h1>`, /scrolls sideways/],
    "text on top of other text": [
      `<p>Tampereen Talvijudo</p><p style="margin-top:-35px">Pohjoisen Judokisat</p>`,
      /overlaps/,
    ],
    "tabs that don't fit": [
      `<div role="tablist" style="display:flex;width:100px;overflow:auto"><button role="tab">Osallistujat</button><button role="tab">Aikataulu</button></div>`,
      /tabs don't fit/,
    ],
  };
  for (const [what, [body, expected]] of Object.entries(broken)) {
    it(`finds ${what}`, async () => {
      assert.match((await problems(body)).join("\n"), expected);
    });
  }

  it("enlarges text with the browser's setting", async () => {
    const size = await onPage("<p>Teksti</p>", async (page) => {
      await setTextSize(page, 200);
      return page.evaluate(() => getComputedStyle(document.body).fontSize);
    });
    assert.equal(size, "32px");
  });
});

describe("the request check", () => {
  it("records and blocks another origin, and a connection hint to it", async () => {
    const context = await browser.newContext();
    try {
      const foreign = await watchRequests(context, "http://judokisa.test");
      await context.route("http://judokisa.test/", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `<link rel="preconnect" href="https://fonts.example"><img src="https://cdn.example/logo.png"><img src="data:,">`,
        }),
      );
      const page = await context.newPage();
      await page.goto("http://judokisa.test/");
      await page.waitForLoadState("networkidle");
      assert.deepEqual(foreign, ["https://cdn.example/logo.png"]);
      assert.deepEqual(await foreignHints(page), ["https://fonts.example/"]);
    } finally {
      await context.close();
    }
  });
});
