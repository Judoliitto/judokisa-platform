import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { derivedUrls } from "./lib.mjs";
import { search } from "./search.mjs";

describe("local addresses (#19)", () => {
  it("follow a port or user set in the environment", () => {
    const urls = derivedUrls({ JUDOKISA_PG_PORT: "6543", JUDOKISA_SMTP_PORT: "2025" });
    assert.equal(new URL(urls.DATABASE_URL).port, "6543");
    assert.equal(urls.SMTP_URL, "smtp://localhost:2025");
    assert.equal(urls.JUDOKISA_MAILPIT_URL, "http://localhost:8025");
    const inbox = derivedUrls({ JUDOKISA_MAILPIT_PORT: "9025" });
    assert.equal(inbox.JUDOKISA_MAILPIT_URL, "http://localhost:9025");
    const other = derivedUrls({ JUDOKISA_PG_USER: "toinen" });
    assert.equal(new URL(other.DATABASE_URL).username, "toinen");
  });
});

describe("tracked search (#721)", () => {
  const rows = [
    "specs/design/Judokisa F1-F10 standalone.html",
    "packages/api-client/src/schema.ts",
    "specs/design/results-mockup.html",
    "apps/web/src/routes.ts",
  ].map((path) => ({ path, number: "2", text: "prefix need.le suffix" }));

  it("reports excluded and limited lines separately and can include all sources", () => {
    assert.equal(
      search(rows, "need.le", { limit: 1 }),
      "specs/design/results-mockup.html:2:prefix need.le suffix\nShown 1/4 matching lines. Excluded 2 (--all), limited 1 (--limit).\n",
    );
    assert.equal(
      search(rows, "need.le", { all: true }),
      rows.map(({ path, text }) => path + ":2:" + text + "\n").join(""),
    );
    assert.equal(search([], "need.le"), "");
  });

  it("shows a late match without dumping long lines", () => {
    const text = "a".repeat(5000) + "need.le" + "b".repeat(5000);
    const result = search([{ path: "file", number: "1", text }], "need.le");
    assert.match(result, /^file:1:…a+need\.leb+…\n$/);
    assert.ok(result.length < 200);
  });
});
