import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { createRequestHandler, type ServerBuild } from "react-router";

// The built public competitor page against a stand-in API: its headers, its source and what it
// shows of an API answer.

const id = (end: string) => `0193a5c0-0000-7000-8000-${end.padStart(12, "0")}`;
const AINO = id("4004");
const NO_RESULTS = id("4005");
const UNSCORED = id("4006");
const HIDDEN = id("4007");
const WITH_AVATAR = id("4008");
const UNKNOWN = id("ffff");
const FAILS = id("eeee");

const row = (name: string, date: string, weightClass: string | null, placement: number | null) => ({
  date,
  competition: { id: id(date.replaceAll("-", "")), slug: "savon-judo", name },
  category: { code: "T18", name: { fi: "U18 tytöt", en: "U18 girls" } },
  weightClass,
  classKey: null as string | null,
  club: "Seinäjoen JS",
  placement,
});
const aino = {
  firstName: "Aino",
  lastName: "Koskinen",
  avatar: null,
  avatarBelt: null,
  clubs: [{ id: id("1"), name: "Seinäjoen JS" }],
  summary: {
    competitions: 2,
    firstPlaces: 1,
    secondPlaces: 0,
    thirdPlaces: 0,
    winsByScore: { ippon: 9, wazaAri: 7, yuko: 0, other: 1, notAvailable: 0 },
  },
  history: [
    { ...row("Savon Judo 2026", "2026-10-17", "-57", 1), classKey: "t18-57" },
    row("Savon Judo 2025", "2025-10-18", "open", null),
  ],
};
const none = { competitions: 0, firstPlaces: 0, secondPlaces: 0, thirdPlaces: 0 };
const noWins = { ippon: 0, wazaAri: 0, yuko: 0, other: 0, notAvailable: 0 };
const answers: Record<string, unknown> = {
  [AINO]: aino,
  [WITH_AVATAR]: { ...aino, avatar: "fox", avatarBelt: "brown" },
  [NO_RESULTS]: { ...aino, summary: { ...none, winsByScore: noWins }, history: [] },
  [UNSCORED]: {
    ...aino,
    summary: { ...aino.summary, winsByScore: { ...noWins, notAvailable: 4 } },
  },
};

const api = createServer((request, response) => {
  const personId = /\/competitors\/([^/?]+)$/.exec(request.url ?? "")?.[1] ?? "";
  const body = answers[personId];
  response.setHeader("content-type", "application/json");
  response.statusCode = body ? 200 : personId === FAILS ? 500 : 404;
  response.end(JSON.stringify(body ?? { code: "x" }));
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

async function open(personId: string, { prefix = "", suffix = "" } = {}) {
  const response = await handle(
    new Request(`http://localhost${prefix}/kilpailijat/${personId}${suffix}`),
  );
  const html = await response.text();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "\n");
  return { status: response.status, headers: Object.fromEntries(response.headers), html, text };
}

describe("AC-REC-001 — Public page shows the achievements", () => {
  it("AC-REC-001: name, club, wins by score and the competitions, without a zero 'not available'", async () => {
    const { status, text, html } = await open(AINO);
    assert.equal(status, 200);
    for (const part of ["Aino Koskinen", "Seinäjoen JS", "Voitot pistein", "Savon Judo 2026"]) {
      assert.ok(text.includes(part), part);
    }
    assert.match(text, /17\.10\.2026/);
    assert.match(text, /−57 kg/);
    assert.match(html, /aria-label="1\. sija"/);
    assert.doesNotMatch(text, /Ei tiedossa/);
    assert.match(text, /\nAK\n/);
  });

  it("AC-REC-007: the chosen avatar with its belt in place of the initials", async () => {
    const { html, text } = await open(WITH_AVATAR);
    assert.match(html, /<svg[^>]*>[\s\S]*fill-belt-brown/);
    assert.doesNotMatch(text, /\nAK\n/);
  });

  it("BR-REC-016: wins without score data have a group of their own", async () => {
    assert.match((await open(UNSCORED)).text, /Ei tiedossa/);
  });

  it("shows 'Ei vielä tuloksia.' in place of zeros", async () => {
    const { status, text } = await open(NO_RESULTS);
    assert.equal(status, 200);
    assert.match(text, /Ei vielä tuloksia\./);
    assert.doesNotMatch(text, /Voitot pistein|Saavutukset/);
    assert.match((await open(NO_RESULTS, { prefix: "/en" })).text, /No results yet\./);
  });
});

describe("BR-REC-023 — The way to the class results", () => {
  const links = (html: string) =>
    [...html.matchAll(/<a [^>]*href="([^"]*\/tulokset\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(
      ([, href, content = ""]) => [href, content.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "")],
    );

  it("BR-REC-023: a competition with published results links to the class, named in the link", async () => {
    for (const [prefix, word] of [
      ["", "tulokset"],
      ["/en", "results"],
    ] as const) {
      const found = links((await open(AINO, { prefix })).html);
      const link = [
        `${prefix}/kilpailut/savon-judo/tulokset/t18-57`,
        `Savon Judo 2026 ${word} T18 −57 kg`,
      ];
      // Once in the table and once in the phone's list; none for the row without a class.
      assert.deepEqual(found, [link, link]);
    }
  });
});

describe("AC-REC-002 — Nothing about losses is public", () => {
  it("AC-REC-002: neither the page nor its source says a word of it", async () => {
    for (const prefix of ["", "/en"]) {
      const { html } = await open(AINO, { prefix });
      assert.doesNotMatch(
        html,
        /tappio|häviö|ottelu|vastustaja|piilot|yksityi|voitto-?%|\bloss|\blost\b|opponent|percentage|\bmatches\b.*(won|lost)|hidden page|private record/i,
      );
    }
  });
});

describe("AC-REC-003 — No page looks the same whatever the reason", () => {
  it("AC-REC-003: the ordinary 'Sivua ei löytynyt' page, the same for every ID", async () => {
    const [hidden, unknown] = [await open(HIDDEN), await open(UNKNOWN)];
    assert.equal(hidden.status, 404);
    assert.match(hidden.text, /Sivua ei löytynyt/);
    assert.deepEqual(hidden.headers, unknown.headers);
    // The language links carry the address asked for.
    assert.equal(hidden.html.replaceAll(HIDDEN, ""), unknown.html.replaceAll(UNKNOWN, ""));
  });
});

describe("AC-REC-010 — Short cache and no indexing", () => {
  for (const suffix of ["", ".data"]) {
    it(`AC-REC-010: the page${suffix} is cached for 5 seconds and not indexed`, async () => {
      const { headers } = await open(AINO, { suffix });
      assert.equal(headers["cache-control"], "public, max-age=5");
      assert.equal(headers["x-robots-tag"], "noindex");
    });

    it(`AC-REC-010: a hidden page${suffix} is 404 and never cached`, async () => {
      const { status, headers } = await open(HIDDEN, { suffix });
      assert.equal(status, 404);
      assert.equal(headers["cache-control"], "private, no-store");
    });
  }

  it("a failure of the API is not cached as the page", async () => {
    for (const suffix of ["", ".data"]) {
      const { status, headers } = await open(FAILS, { suffix });
      assert.equal(status, 500);
      assert.doesNotMatch(headers["cache-control"] ?? "", /public/);
    }
  });
});
