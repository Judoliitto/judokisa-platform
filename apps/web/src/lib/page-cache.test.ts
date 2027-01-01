import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import { createRequestHandler, type ServerBuild } from "react-router";
import { T18_57 } from "../../../../packages/ui/src/test/results-fixtures.ts";

// The Cache-Control of the built pages against a stand-in API (api/conventions.md §10): every
// public page, its errors and its data requests, and who may keep what.

const ID = "0193a5c0-0000-7000-8000-000000000001";
const PERSON = "0193a5c0-0000-7000-8000-000000004004";
const SLUG = "savon-judo-2026";
const OLD_SLUG = "savon-judo-vanha";
/** A competition that has no results tab, and one whose address the API answers with a failure. */
const NO_RESULTS = "ei-tuloksia";
const BROKEN = "rikki";

const competition = (slug: string) => ({
  id: ID,
  slug,
  name: "Savon Judo 2026",
  status: "published",
  level: "Muu",
  area: null,
  startsOn: "2027-02-06",
  endsOn: "2027-02-06",
  registrationState: "closed",
  registrationOpensAt: null,
  registrationClosesAt: null,
  changesAllowedUntil: null,
  registeredCount: 0,
  maxEntries: null,
  venueName: null,
  streetAddress: null,
  city: "Kuopio",
  cancellationReason: null,
  previousEdition: null,
  weighIn: null,
  entryFee: null,
  paymentInstructions: null,
  tatamiCount: null,
  referees: null,
  tabs: slug === NO_RESULTS ? ["overview"] : ["overview", "competitors", "video", "results"],
});

const results = {
  ...T18_57,
  category: { code: "T18", name: { fi: "U18 tytöt", en: "U18 girls" } },
  weightClass: "-57",
  updatedAt: "2026-10-17T15:12:00Z",
};

const competitor = {
  firstName: "Aino",
  lastName: "Koskinen",
  avatar: null,
  avatarBelt: null,
  clubs: [],
  summary: {
    competitions: 0,
    firstPlaces: 0,
    secondPlaces: 0,
    thirdPlaces: 0,
    winsByScore: { ippon: 0, wazaAri: 0, yuko: 0, other: 0, notAvailable: 0 },
  },
  history: [],
};

function answer(path: string): unknown {
  if (path === "/competitions") return { items: [], nextCursor: null };
  if (path === "/clubs") return { items: [], nextCursor: null };
  if (path === `/competitors/${PERSON}`) return competitor;
  const [, key, rest = ""] = /^\/competitions\/([^/]+)(\/.*)?$/.exec(path) ?? [];
  if (key === ID) {
    if (rest === "/results") return { classes: [results] };
    if (rest === `/results/${results.key}`) return results;
    if (rest === "/club-medals") return { clubs: [] };
    return undefined;
  }
  if (key !== SLUG && key !== NO_RESULTS) return undefined;
  if (rest === "") return competition(key);
  if (rest === "/categories") return { items: [] };
  if (rest === "/competitors") return { registeredCount: 0, waitlistedCount: 0, categories: [] };
  if (rest === "/video") return { competitionName: "Savon Judo 2026", streams: [] };
  return undefined;
}

const api = createServer((request, response) => {
  const path = new URL(request.url ?? "", "http://api").pathname.replace(/^\/api(\/v1)?/, "");
  if (path.includes(OLD_SLUG)) {
    response.writeHead(308, { location: (request.url ?? "").replace(OLD_SLUG, SLUG) }).end();
    return;
  }
  const body = answer(path);
  response.setHeader("content-type", "application/json");
  response.statusCode = body ? 200 : path.includes(BROKEN) ? 500 : 404;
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

async function open(path: string, init: RequestInit = {}) {
  const response = await handle(new Request(`http://localhost${path}`, init));
  await response.text();
  return {
    status: response.status,
    cache: response.headers.get("cache-control"),
    cookie: response.headers.get("set-cookie"),
    vary: response.headers.get("vary"),
  };
}

/** The address of a page's data, as React Router asks for it when moving between pages. */
function dataPath(path: string): string {
  const [pathname = "", query] = path.split("?");
  const data = pathname === "/" ? "/_.data" : `${pathname}.data`;
  return query === undefined ? data : `${data}?${query}`;
}

/** The page's address in Finnish and in English, each as a document and as data. */
function everyWay(path: string): string[] {
  const english =
    path === "/" ? "/en" : path.startsWith("/?") ? `/en${path.slice(1)}` : `/en${path}`;
  return [path, english].flatMap((one) => [one, dataPath(one)]);
}

const MINUTE = "public, max-age=60";
const LIVE = "public, max-age=5";
const SLOW = "public, max-age=60, stale-while-revalidate=300";
const NOT_CACHED = "private, no-store";

const competitionPage = `/kilpailut/${SLUG}`;
const PUBLIC_PAGES: [string, string][] = [
  ["/", MINUTE],
  ["/?past=1&area=south&q=judo", MINUTE],
  [competitionPage, MINUTE],
  [`${competitionPage}/kilpailijat`, MINUTE],
  [`${competitionPage}/video`, MINUTE],
  [`${competitionPage}/ilmoittautuminen`, MINUTE],
  [`${competitionPage}/tulokset`, LIVE],
  [`${competitionPage}/tulokset?view=medals`, LIVE],
  [`${competitionPage}/tulokset/${results.key}`, LIVE],
  [`/kilpailijat/${PERSON}`, LIVE],
  ["/seurat", SLOW],
  ["/seurat?q=judo", SLOW],
];

describe("The public pages' cache times (api/conventions.md §10)", () => {
  for (const [path, time] of PUBLIC_PAGES) {
    it(`${path}: ${time}, as a page and as data, in both languages`, async () => {
      for (const one of everyWay(path)) {
        const { status, cache, cookie, vary } = await open(one);
        assert.equal(status, 200, one);
        assert.equal(cache, time, one);
        // So that the browser reads the page anew once the user has changed something.
        assert.equal(vary, "Cookie", one);
        assert.equal(cookie, null, one);
      }
      assert.equal((await open(path, { method: "HEAD" })).cache, time);
    });
  }

  it("data of a part of the page's loaders keeps the page's time", async () => {
    for (const routes of ["root", "routes/competition", "routes/competition-overview"]) {
      const path = `${competitionPage}.data?_routes=${encodeURIComponent(routes)}`;
      assert.equal((await open(path)).cache, MINUTE, routes);
    }
  });
});

describe("Errors and 'not found' are never kept", () => {
  const NOT_FOUND = [
    "/ei-sivua",
    "/sv/seurat",
    "/kilpailut/tuntematon",
    "/kilpailut/tuntematon/kilpailijat",
    "/kilpailut/tuntematon/video",
    "/kilpailut/tuntematon/ilmoittautuminen",
    `/kilpailut/${NO_RESULTS}/tulokset`,
    `/kilpailut/${SLUG}/tulokset/tuntematon`,
    "/kilpailijat/0193a5c0-0000-7000-8000-00000000ffff",
  ];
  for (const path of NOT_FOUND) {
    it(`${path}: 404, ${NOT_CACHED}`, async () => {
      for (const one of everyWay(path)) {
        const { status, cache } = await open(one);
        assert.equal(status, 404, one);
        assert.equal(cache, NOT_CACHED, one);
      }
    });
  }

  it("a failure of the API is not cached as the page", async () => {
    const paths = [
      `/kilpailut/${BROKEN}`,
      `/kilpailut/${BROKEN}/kilpailijat`,
      `/kilpailut/${BROKEN}/video`,
      `/kilpailut/${BROKEN}/tulokset`,
    ];
    for (const path of paths.flatMap(everyWay)) {
      const { status, cache } = await open(path);
      assert.equal(status, 500, path);
      assert.equal(cache, NOT_CACHED, path);
    }
  });

  it("a posted form's answer is not kept", async () => {
    for (const path of ["/", "/_.data", "/seurat"]) {
      assert.equal((await open(path, { method: "POST" })).cache, NOT_CACHED, path);
    }
  });

  it("an old address of a competition gets no public time", async () => {
    for (const path of everyWay(`/kilpailut/${OLD_SLUG}`)) {
      const { status, cache } = await open(path);
      assert.ok([202, 308].includes(status), path);
      assert.doesNotMatch(cache ?? "", /public/, path);
    }
  });
});

describe("A session or a key: the shared cache keeps nothing", () => {
  const CREDENTIALS = [
    { cookie: "judokisa_session=made-up" },
    { authorization: "Bearer made-up" },
    { "judokisa-app-key": "made-up" },
  ];
  for (const headers of CREDENTIALS) {
    it(`${Object.keys(headers).join()}: every public page is private`, async () => {
      for (const [path, time] of PUBLIC_PAGES) {
        for (const one of [path, dataPath(path)]) {
          const { cache, cookie, vary } = await open(one, { headers });
          assert.equal(cache, time.replace("public", "private"), one);
          assert.equal(vary, "Cookie", one);
          assert.equal(cookie, null, one);
        }
      }
    });
  }
});

describe("Signed-in pages are never kept", () => {
  const SIGNED_IN = [
    "/kirjaudu",
    "/tervetuloa",
    "/syntymaaika",
    "/kutsu",
    "/omat",
    "/omat/tiedot",
    "/omat/henkilot",
    "/omat/historia",
    "/omat/ilmoittautumiset",
    "/hallinta/kilpailut",
    "/hallinta/kilpailut/uusi",
    `/hallinta/kilpailut/${ID}`,
    `/hallinta/kilpailut/${ID}/tulokset`,
    "/yllapito",
    "/yllapito/pyynnot",
    `/yllapito/henkilot/${PERSON}`,
  ];
  for (const path of SIGNED_IN) {
    it(`${path}: ${NOT_CACHED}`, async () => {
      for (const one of everyWay(path)) {
        assert.equal((await open(one)).cache, NOT_CACHED, one);
      }
    });
  }
});

describe("The search and the API's documentation are as they were", () => {
  for (const path of ["/haku", "/api-docs"]) {
    it(`${path}: no Cache-Control`, async () => {
      for (const one of everyWay(path)) {
        const { status, cache } = await open(one);
        assert.equal(status, 200, one);
        assert.equal(cache, null, one);
      }
    });
  }
});
