import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { siteRequest } from "./site-request.ts";

const from = (headers: Record<string, string>, init: RequestInit = {}) =>
  siteRequest(new Request("https://gateway.example.test/haku?a=1", { ...init, headers }));

describe("the address of a request behind CloudFront", () => {
  it("is the visitor's, with the same method, headers and body", async () => {
    const request = from(
      { "x-forwarded-host": "site.example.test", origin: "https://site.example.test" },
      { method: "POST", body: "q=virtanen" },
    );
    assert.equal(request.url, "https://site.example.test/haku?a=1");
    assert.equal(request.method, "POST");
    assert.equal(request.headers.get("origin"), "https://site.example.test");
    assert.equal(await request.text(), "q=virtanen");
  });

  it("stays as it was without the header, or when the header isn't a host name", () => {
    for (const host of [undefined, "", "a.test/path", "user@a.test", "a.test, b.test", "a b"]) {
      const request = from(host === undefined ? {} : { "x-forwarded-host": host });
      assert.equal(request.url, "https://gateway.example.test/haku?a=1", String(host));
    }
  });
});
