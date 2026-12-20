import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CLUB_MAX_PAGES,
  CLUB_PAGE_SIZE,
  type ClubPage,
  countryName,
  listAllClubs,
  readSearch,
} from "./clubs.ts";

function recordingLog() {
  const calls: { event: string; fields: unknown }[] = [];
  return {
    calls,
    log: {
      error: (event: string, fields: unknown) => {
        calls.push({ event, fields });
      },
    },
  };
}

/** A fake API: `pages` pages in a row, the last one without a next cursor. */
function fakeApi(pages: number) {
  const cursors: (string | undefined)[] = [];
  const fetchPage = (cursor: string | undefined): Promise<ClubPage<number>> => {
    cursors.push(cursor);
    const index = cursors.length;
    return Promise.resolve({
      items: [index],
      nextCursor: index < pages ? `c${String(index)}` : null,
    });
  };
  return { cursors, fetchPage };
}

describe("club list page", () => {
  it("reads the search from the address, trimmed and cut to the API's limit", () => {
    assert.equal(readSearch(new URLSearchParams("q=+Tampere+")), "Tampere");
    assert.equal(readSearch(new URLSearchParams("")), "");
    assert.equal(readSearch(new URLSearchParams(`q=${"x".repeat(150)}`)).length, 100);
  });

  it("names the country in the page's language", () => {
    assert.equal(countryName("FI", "fi"), "Suomi");
    assert.equal(countryName("FI", "en"), "Finland");
  });

  it("reads every page and logs nothing when the list ends", async () => {
    const api = fakeApi(3);
    const { calls, log } = recordingLog();
    const clubs = await listAllClubs(api.fetchPage, log);
    assert.deepEqual(clubs, [1, 2, 3]);
    assert.deepEqual(api.cursors, [undefined, "c1", "c2"]);
    assert.deepEqual(calls, []);
  });

  it("stops at the page cap, logs the numbers only and keeps what it read", async () => {
    const api = fakeApi(CLUB_MAX_PAGES + 1);
    const { calls, log } = recordingLog();
    const clubs = await listAllClubs(api.fetchPage, log);
    assert.equal(api.cursors.length, CLUB_MAX_PAGES);
    assert.equal(clubs.length, CLUB_MAX_PAGES);
    assert.deepEqual(calls, [
      {
        event: "web.clubs_list_truncated",
        fields: { pages: CLUB_MAX_PAGES, pageSize: CLUB_PAGE_SIZE },
      },
    ]);
  });

  it("does not log when the last allowed page is the final one", async () => {
    const api = fakeApi(CLUB_MAX_PAGES);
    const { calls, log } = recordingLog();
    const clubs = await listAllClubs(api.fetchPage, log);
    assert.equal(clubs.length, CLUB_MAX_PAGES);
    assert.deepEqual(calls, []);
  });
});
