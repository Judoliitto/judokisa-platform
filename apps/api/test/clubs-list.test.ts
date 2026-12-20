// The club list's pure parts: query parsing and cursors (features/clubs.md §4).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clubSql, encodeClubCursor, parseClubQuery } from "../src/clubs/list.ts";
import { ApiProblem } from "../src/problem.ts";

const now = new Date("2026-11-22T10:00:00+02:00");
const parse = (query: string) => parseClubQuery(new URLSearchParams(query), now);
const isBadRequest = (error: unknown) =>
  error instanceof ApiProblem && error.status === 400 && error.code === "malformed_request";

describe("club list query", () => {
  it("lists approved clubs, 50 per page, unless asked otherwise (BR-CLB-001)", () => {
    const query = parse("");
    assert.equal(query.limit, 50);
    assert.equal(query.includePending, false);
    assert.match(clubSql(query).sql, /status = 'approved'/);
    assert.match(clubSql(parse("includePending=true")).sql, /status IN \('approved', 'pending'\)/);
  });

  it("folds the search text and never puts it into the SQL", () => {
    assert.equal(parse("q=  SEINÄJOEN ").q, "seinajoen");
    const { sql, params } = clubSql(parse("q=x'--"));
    assert.ok(!sql.includes("x'--"));
    assert.ok(params.includes("x'--"));
  });

  it("refuses malformed and repeated values", () => {
    for (const query of [
      "country=fi",
      "country=FIN",
      "includePending=1",
      "limit=201",
      "limit=0",
      "q=a&q=b",
      "cursor=abc",
      `q=${"x".repeat(101)}`,
    ]) {
      assert.throws(() => parse(query), isBadRequest, query);
    }
  });

  it("accepts a cursor for 24 hours", () => {
    const key = { sortName: "tampereen judo", id: "0193a5c0-0000-7000-8000-000000001101" };
    assert.deepEqual(parse(`cursor=${encodeClubCursor(key, now)}`).after, key);
    const old = encodeClubCursor(key, new Date(now.getTime() - 25 * 60 * 60 * 1000));
    assert.throws(() => parse(`cursor=${old}`), isBadRequest);
  });
});
