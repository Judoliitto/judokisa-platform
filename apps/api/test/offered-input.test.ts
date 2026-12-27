// Input that the database can't take is refused before it gets there, on the operations offered to
// outside apps: query parameters, cursors and path keys (BR-API-012: each answers only the codes
// its description lists).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { API_BASE, createApp } from "../src/app.ts";
import { routes } from "../src/routes/index.ts";
import { testServices } from "./services.ts";

const AT = "2026-11-22T10:00:00+02:00";
const ID = "0193a5c0-0000-7000-8000-000000000202";
const ISSUED = new Date(AT).getTime();

const cursor = (parts: unknown[]) => Buffer.from(JSON.stringify(parts)).toString("base64url");
const calendar = (name: string) =>
  `/competitions?cursor=${cursor(["upcoming", "2026-12-12", name, ID, ISSUED])}`;
const clubs = (sortName: string, id: string) =>
  `/clubs?cursor=${cursor(["clubs", sortName, id, ISSUED])}`;

/** A query here would throw, and the answer would be 500. */
async function answer(path: string): Promise<[number, string]> {
  const app = createApp({ routes, services: testServices(AT), logSink: () => undefined });
  const response = await app.request(`http://localhost${API_BASE}${path}`);
  const body = (await response.json()) as { code: string };
  return [response.status, body.code];
}

const MALFORMED = {
  "a NUL in the competition search": "/competitions?q=a%00b",
  "a month of the year 0000": "/competitions?month=0000-01",
  "a NUL in a competition cursor": calendar("a\0"),
  "a lone surrogate in a competition cursor": calendar("\ud800"),
  "a NUL in the club search": "/clubs?q=%00",
  "a NUL in a club cursor": clubs("a\0", ID),
  "a lone surrogate in a club cursor": clubs("\ud800", ID),
  "hyphens as the ID in a club cursor": clubs("a", "-".repeat(36)),
  "zeros without hyphens as the ID in a club cursor": clubs("a", "0".repeat(36)),
};

describe("input that the database can't take", () => {
  for (const [what, path] of Object.entries(MALFORMED)) {
    it(`answers 400 malformed_request for ${what}`, async () => {
      assert.deepEqual(await answer(path), [400, "malformed_request"]);
    });
  }

  // The video page lists no 400 for its key: like the other pages of a competition, 404.
  for (const key of ["%00", "a%00"]) {
    it(`answers 404 not_found for the video page of ${key}`, async () => {
      assert.deepEqual(await answer(`/competitions/${key}/video`), [404, "not_found"]);
    });
  }
});
