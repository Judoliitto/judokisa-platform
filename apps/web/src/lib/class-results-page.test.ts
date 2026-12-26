import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { createRequestHandler, type ServerBuild } from "react-router";
import {
  P11_50,
  P15_50,
  T13_40,
  T15_36,
  T18_57,
} from "../../../../packages/ui/src/test/results-fixtures.ts";

// The built class page against a stand-in API with the classes of the "completed" files: its
// headers and what the server renders, which is what shows without JavaScript.

const SLUG = "savon-judo-2026";
const ID = "0193a5c0-0000-7000-8000-000000000001";

const category = (code: string, fi: string) => ({ code, name: { fi, en: fi } });
const answer = (results: typeof T18_57, code: string, weightClass: string) => ({
  ...results,
  category: category(code, `${code} sarja`),
  weightClass,
  updatedAt: "2026-10-17T15:12:00Z",
});
const unknown = { ...answer(T18_57, "T18", "-63"), key: "t18-63", structure: { kind: "unknown" } };
// Three with a win each, ordered by the source in a way that wins and points don't explain.
const tied = answer(T15_36, "T15", "-40");
const [pool] = tied.structure.pools ?? [];
assert.ok(pool);
const even = {
  ...tied,
  key: "t15-40",
  structure: {
    kind: "pool",
    pools: [{ ...pool, rows: pool.rows.toReversed() }],
  },
};
const classes = [
  answer(T18_57, "T18", "-57"),
  answer(P15_50, "P15", "-50"),
  answer(T15_36, "T15", "-36"),
  answer(P11_50, "P11", "-50"),
  answer(T13_40, "T13", "-40"),
  unknown,
  even,
];

const api = createServer((request, response) => {
  const url = request.url ?? "";
  const key = /\/results\/([a-z0-9-]+)$/.exec(url)?.[1];
  let body: unknown;
  if (url.endsWith(`/competitions/${SLUG}`)) body = { id: ID, slug: SLUG, name: "Savon Judo 2026" };
  else if (url.endsWith(`/competitions/${ID}/results`)) body = { classes };
  else if (key) body = classes.find((one) => one.key === key);
  response.setHeader("content-type", "application/json");
  response.statusCode = body ? 200 : 404;
  response.end(JSON.stringify(body ?? { code: "not_found" }));
});

let handle: (request: Request) => Promise<Response>;

before(async () => {
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  const address = api.address();
  assert.ok(address && typeof address === "object");
  process.env["API_ORIGIN"] = "http://127.0.0.1:" + String(address.port);
  const server = new URL("../../build/server/index.js", import.meta.url);
  handle = createRequestHandler((await import(server.href)) as ServerBuild, "production");
});

after(() => api.close());

async function open(path: string) {
  const response = await handle(new Request(`http://localhost${path}`));
  const html = await response.text();
  const body = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!-- -->/g, "");
  const text = body.replace(/<[^>]+>/g, "\n").replace(/\n+/g, "\n");
  return { status: response.status, headers: response.headers, html: body, text };
}
const openClass = (key: string, prefix = "") => open(`${prefix}/kilpailut/${SLUG}/tulokset/${key}`);
const count = (text: string, part: string) => text.split(part).length - 1;

describe("AC-RES-010: class pages are not indexed", () => {
  it("AC-RES-010: the header, the robots tag and no sitemap", async () => {
    for (const prefix of ["", "/en"]) {
      const page = await openClass("t18-57", prefix);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get("x-robots-tag"), "noindex");
      assert.equal(page.headers.get("cache-control"), "public, max-age=5");
      assert.ok(page.html.includes('<meta name="robots" content="noindex"/>'));
      assert.ok(!page.html.includes("og:"));
    }
    assert.equal((await open("/sitemap.xml")).status, 404);
  });

  it("answers 404 for a class or competition without results, and caches it nowhere", async () => {
    for (const path of [`/kilpailut/${SLUG}/tulokset/x`, "/kilpailut/muu/tulokset/t18-57"]) {
      const page = await open(path);
      assert.equal(page.status, 404);
      assert.equal(page.headers.get("cache-control"), "private, no-store");
    }
  });
});

describe("the class page", () => {
  it("has a title with a true minus, the draw and the classes beside it", async () => {
    const page = await openClass("p15-50");
    assert.match(page.html, /<h1[^>]*>P15 −50 kg<\/h1>/);
    assert.ok(page.text.includes("7 kilpailijaa · "));
    assert.ok(page.html.includes(`href="/kilpailut/${SLUG}/tulokset/t18-57"`));
    assert.ok(page.html.includes(`href="/kilpailut/${SLUG}/tulokset/t15-36"`));
    assert.match(page.text, /Edellinen painoluokka:\s+T18 −57 kg/);
    const english = await openClass("t18-57", "/en");
    assert.ok(english.text.includes("Placements"));
    assert.ok(!english.text.includes("Edellinen"));
  });

  it("AC-RES-003: rounds up to the final, a marked bye, repechage apart", async () => {
    const { text } = await openClass("p15-50");
    for (const part of ["Puolivälierä", "Välierä", "Finaali", "suoraan jatkoon"]) {
      assert.ok(text.includes(part), part);
    }
    assert.ok(text.includes("Keräily ja pronssiottelut"));
  });

  it("AC-RES-004: one pool with its table, order and standings points", async () => {
    const { text, html } = await openClass("t15-36");
    assert.ok(text.includes("Pooli A, taulukko") || html.includes("Pooli A, taulukko"));
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    const names = ["Oona Vuorensola", "Vilma Kaislaranta", "Enni Kuusimäki", "Unna Koivuranta"];
    const places = names.map((name) => table.indexOf(`>${name}<`));
    assert.ok(places.every((place, index) => place > (places[index - 1] ?? 0)));
    assert.ok(text.includes("0 sijoituspistettä"));
    assert.ok(!text.includes("Sijoitus tulospalvelun mukaan"));
  });

  it("AC-RES-005: two pools with a calculated order, and a best of three", async () => {
    const pools = await openClass("p11-50");
    for (const part of ["Jatko-ottelut", "Pooli A", "Pooli B", "laskettu otteluista"]) {
      assert.ok(pools.text.includes(part), part);
    }
    const best = await openClass("t13-40");
    assert.ok(best.text.includes("Paras kolmesta: "));
    assert.ok(best.text.includes("Kolmatta ottelua ei tarvittu."));
  });

  it("AC-RES-006: an unknown draw is a list in number order, and the page says so", async () => {
    const { text, html } = await openClass("t18-63");
    assert.ok(text.includes("Ottelukaaviota ei ole saatavilla."));
    assert.ok(!html.includes("<table"));
    const numbers = [...text.matchAll(/Ott\. (\d+)/g)].map((match) => Number(match[1]));
    assert.deepEqual(
      numbers,
      [...numbers].sort((a, b) => a - b),
    );
    assert.equal(numbers.length, T18_57.matches.length);
  });

  it("AC-RES-007: the winning score, golden score, walkover and three shidos", async () => {
    const final = await openClass("t18-57");
    for (const part of ["Ippon", "1:57", "jatkoaika", "Luovutus"]) {
      assert.ok(final.text.includes(part), part);
    }
    const shidos = await openClass("p15-50");
    assert.ok(shidos.text.includes("Hansoku-make"));
    assert.ok(shidos.text.includes("3 shidoa"));
  });

  it("AC-RES-028: the received order stays, and the page says whose it is", async () => {
    const { text, html } = await openClass("t15-40");
    assert.ok(text.includes("Sijoitus tulospalvelun mukaan"));
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    assert.ok(table.indexOf(">Unna Koivuranta<") < table.indexOf(">Oona Vuorensola<"));
  });

  it("lists every match for a phone without JavaScript", async () => {
    const { html } = await openClass("t18-57");
    const list = html.slice(html.indexOf("<noscript>"), html.indexOf("</noscript>"));
    assert.equal(count(list, "<article"), T18_57.matches.length);
  });
});
