import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { derivedUrls } from "./lib.mjs";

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
