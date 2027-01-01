import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { createRequestHandler, type ServerBuild } from "react-router";

type Handle = (request: Request) => Promise<Response>;

/** The built server as it is in an environment. Its settings are read when it is loaded. */
async function serverIn(environment: string): Promise<Handle> {
  process.env["API_ORIGIN"] = "http://127.0.0.1:9";
  process.env["JUDOKISA_ENV"] = environment;
  const server = new URL(`../../build/server/index.js?${environment}`, import.meta.url);
  return createRequestHandler((await import(server.href)) as ServerBuild, "production");
}

const notices = {
  fi: "Testisivusto.</strong> Kaikki tiedot ovat keksittyjä.",
  en: "Test site.</strong> All data is made up.",
};
const noindex = '<meta name="robots" content="noindex, nofollow"/>';

async function open(handle: Handle, path: string) {
  const response = await handle(new Request(`http://localhost${path}`));
  return { status: response.status, html: (await response.text()).replaceAll("<!-- -->", "") };
}

// Pages, a page that doesn't exist at each depth, and a page whose data can't be read.
const pages = [
  { path: "/omat", locale: "fi", status: 200 },
  { path: "/en/omat", locale: "en", status: 200 },
  { path: "/ei-ole", locale: "fi", status: 404 },
  { path: "/ei/ole/olemassa", locale: "fi", status: 404 },
  { path: "/en/no/such/page", locale: "en", status: 404 },
  { path: "/", locale: "fi" },
] as const;

for (const environment of ["staging", "preview"]) {
  describe(`the site in ${environment}`, () => {
    let handle: Handle;
    before(async () => {
      handle = await serverIn(environment);
    });

    for (const { path, locale, ...expected } of pages) {
      it(`${path} says that it is a test site and is kept out of search engines`, async () => {
        const { status, html } = await open(handle, path);
        if ("status" in expected) assert.equal(status, expected.status);
        assert.ok(html.includes(notices[locale]), html.slice(0, 2000));
        assert.ok(html.includes(noindex));
      });
    }
  });
}

for (const environment of ["production", "local"]) {
  describe(`the site in ${environment}`, () => {
    it("has no notice and can be indexed", async () => {
      const handle = await serverIn(environment);
      for (const { path } of pages) {
        const { html } = await open(handle, path);
        assert.ok(!html.includes("Testisivusto") && !html.includes("Test site"), path);
        assert.ok(!html.includes(noindex), path);
      }
    });
  });
}
