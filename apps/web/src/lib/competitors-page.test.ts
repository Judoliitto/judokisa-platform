import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { after, before, describe, it } from "node:test";
import { createRequestHandler, type ServerBuild } from "react-router";

// The built Competitors page against a stand-in API: what it shows of an API answer.

const participant = (
  firstName: string,
  lastName: string,
  nationality: string,
  grade: string | null = null,
  birthYear: number | null = null,
) => ({
  firstName,
  lastName,
  nationality,
  club: null,
  grade,
  birthYear,
});

const JOEL = "0193a5c0-0000-7000-8000-000000004050";

const list = {
  registeredCount: 2,
  waitlistedCount: 0,
  categories: [
    {
      categoryId: "0193a5c0-0000-7000-8000-000000000301",
      entryType: "individual",
      code: "M",
      name: { fi: "Miehet", en: "Men" },
      registeredCount: 2,
      waitlistedCount: 0,
      weightClasses: [
        {
          weightClass: "-73",
          competitors: [
            {
              participants: [
                { ...participant("Joel", "Karppinen", "FIN", "kyu3", 2001), publicPageId: JOEL },
              ],
            },
            { participants: [participant("Lauri", "Peltonen", "SWE")] },
          ],
        },
      ],
    },
  ],
};

/** The competition's level by slug; "peruttu" is cancelled. */
const levels: Record<string, string> = { kansainvalinen: "KV", kansallinen: "SM" };

const api = createServer((request, response) => {
  const [, slug = "", rest] =
    /\/competitions\/([^/?]+)(\/competitors)?/.exec(request.url ?? "") ?? [];
  const level = levels[slug];
  if (rest && level === undefined) {
    response.writeHead(404).end();
    return;
  }
  response.setHeader("content-type", "application/json");
  response.end(
    JSON.stringify(
      rest
        ? list
        : {
            slug,
            name: "Testikisa",
            status: level === undefined ? "cancelled" : "published",
            level: level ?? "Muu",
            area: null,
            startsOn: "2027-02-06",
            endsOn: "2027-02-06",
            registrationState: "closed",
            registrationOpensAt: null,
            registrationClosesAt: null,
            changesAllowedUntil: null,
            registeredCount: 2,
            maxEntries: null,
            venueName: null,
            city: "Espoo",
            cancellationReason: null,
            previousEdition: null,
            tabs: level === undefined ? ["overview"] : ["overview", "competitors"],
          },
    ),
  );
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

/** The page's rendered text, without the data React Router embeds for hydration. */
async function page(
  slug: string,
  prefix = "",
): Promise<{ status: number; text: string; links: string[] }> {
  const response = await handle(
    new Request(`http://localhost${prefix}/kilpailut/${slug}/kilpailijat`),
  );
  const html = await response.text();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "\n");
  // The table and the phone rows both have the name, so a link is there twice.
  const links = [...html.matchAll(/<a [^>]*href="([^"]*\/kilpailijat\/[0-9a-f-]+)"[^>]*>([^<]*)/g)]
    .map(([, href = "", name = ""]) => `${name} ${href}`)
    .filter((link, index, all) => all.indexOf(link) === index);
  return { status: response.status, text, links };
}

describe("BR-REG-024 — Nationality on the public competitor list", () => {
  it("BR-REG-024: in a level KV competition the country is a column, FIN included", async () => {
    const { status, text } = await page("kansainvalinen");
    assert.equal(status, 200);
    // A column of its own: every code in it, FIN included, and none after the name.
    assert.match(text, /\nMaa\n/);
    assert.match(text, /\nFIN\n/);
    assert.match(text, /\nSWE\n/);
    assert.doesNotMatch(text, /\((FIN|SWE)\)/);
  });

  it("BR-REG-024: grade, year of birth and weight class are in the server-rendered page", async () => {
    const { text } = await page("kansallinen");
    assert.match(text, /3\. kyu/);
    assert.match(text, /s\. 2001/);
    assert.match(text, /M −73 kg/);
    assert.doesNotMatch(text, /kyu3/);
  });

  it("BR-REG-024: in other competitions only a code other than FIN shows", async () => {
    const { status, text } = await page("kansallinen");
    assert.equal(status, 200);
    assert.match(text, /Karppinen Joel/);
    assert.doesNotMatch(text, /\(FIN\)/);
    assert.match(text, /Peltonen Lauri \(SWE\)/);
  });
});

describe("AC-REC-012 — Names in the competitor list link to visible pages", () => {
  it("AC-REC-012: a name with a public page is a link, and another is plain text", async () => {
    const { links, text } = await page("kansallinen");
    assert.deepEqual(links, [`Karppinen Joel /kilpailijat/${JOEL}`]);
    assert.match(text, /Peltonen Lauri \(SWE\)/);
  });

  it("AC-REC-012: in English the link leads to the English page", async () => {
    const { links } = await page("kansallinen", "/en");
    assert.deepEqual(links, [`Karppinen Joel /en/kilpailijat/${JOEL}`]);
  });
});

describe("BR-CMP-005 — A cancelled competition", () => {
  it("BR-CMP-005: has no Competitors page", async () => {
    assert.equal((await page("peruttu")).status, 404);
  });
});
