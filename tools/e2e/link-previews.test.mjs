// AC-CMP-019 (features/competitions.md): the calendar and competition pages carry link
// previews in their own language, and a competition that is not public has none. Reads the
// server-rendered HTML of the running local stack, like a link preview service: run `pnpm dev`,
// then `pnpm test:e2e`.
/* global fetch, AbortSignal -- Node.js 24 globals */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { localEnv, port } from "../dev/lib.mjs";

const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;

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
});

/** The meta tags of a page, by `property` or `name`, and its title. */
async function preview(path) {
  const response = await fetch(origin + path);
  const html = await response.text();
  const tags = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/g)) {
    const key = /(?:property|name)="([^"]+)"/.exec(tag)?.[1];
    const content = /content="([^"]*)"/.exec(tag)?.[1];
    if (key && content !== undefined) tags[key] = content.replaceAll("&amp;", "&");
  }
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];
  return { status: response.status, title, tags };
}

describe("AC-CMP-019 — Link previews", () => {
  it("AC-CMP-019: Tampereen Talvijudo 2026 previews its name, date, place and registration state in Finnish", async () => {
    const { status, title, tags } = await preview("/kilpailut/tampereen-talvijudo-2026");
    assert.equal(status, 200);
    assert.equal(title, "Tampereen Talvijudo 2026 – Judokisa");
    assert.equal(tags["og:title"], "Tampereen Talvijudo 2026");
    assert.equal(tags["og:type"], "website");
    assert.equal(tags["og:site_name"], "Judokisa");
    assert.equal(tags["og:locale"], "fi_FI");
    for (const part of ["la 12.12.2026", "Tampere", "Ilmoittautuminen auki 1.12.2026 asti"]) {
      assert.ok(tags["og:description"]?.includes(part), part);
    }
    assert.equal(tags["description"], tags["og:description"]);
  });

  it("AC-CMP-019: the English page previews in English", async () => {
    const { tags } = await preview("/en/kilpailut/tampereen-talvijudo-2026");
    assert.equal(tags["og:locale"], "en_GB");
    assert.ok(tags["og:description"]?.includes("Sat 12.12.2026"));
    assert.ok(tags["og:description"]?.includes("Registration open until 1.12.2026"));
  });

  it("AC-CMP-019: the cancelled Rovaniemen Joulujudo 2026 says it is cancelled", async () => {
    const { tags } = await preview("/kilpailut/rovaniemen-joulujudo-2026");
    assert.ok(tags["og:description"]?.includes("Peruttu"));
  });

  for (const [prefix, locale] of [
    ["", "fi_FI"],
    ["/en", "en_GB"],
  ]) {
    it(`AC-CMP-019: the video page has a preview in ${locale}`, async () => {
      const { status, title, tags } = await preview(
        `${prefix}/kilpailut/lahden-marraskuun-judo-2026/video`,
      );
      assert.equal(status, 200);
      assert.ok(title?.includes("Lahden Marraskuun Judo 2026"));
      assert.equal(tags["og:title"], title);
      assert.equal(tags["og:description"], tags["description"]);
      assert.ok(tags["og:description"]);
      assert.equal(tags["og:type"], "website");
      assert.equal(tags["og:site_name"], "Judokisa");
      assert.equal(tags["og:locale"], locale);
    });
  }

  it("AC-CMP-019: the calendar has a preview", async () => {
    const { title, tags } = await preview("/");
    assert.equal(title, "Judokisa – Suomen Judoliiton kilpailut");
    assert.ok(tags["og:title"]);
    assert.ok(tags["og:description"]);
  });

  it("AC-CMP-019: the draft Espoon Kevätjudo 2027 answers 404 with no preview of it", async () => {
    const { status, title, tags } = await preview("/kilpailut/espoon-kevatjudo-2027");
    assert.equal(status, 404);
    assert.ok(!title?.includes("Espoon"));
    assert.equal(tags["og:title"], undefined);
  });
});
