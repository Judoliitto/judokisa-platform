import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { it } from "node:test";
import { createRequestHandler, type ServerBuild } from "react-router";

it("AC-CMP-009: an API redirect also redirects the public web address, preserving language, tab and query", async (t) => {
  const oldSlug = "espoon-kevat-judo-2027";
  const slug = "kevatjudo-2027";
  const api = createServer((request, response) => {
    const path = request.url ?? "";
    if (path.includes(oldSlug)) {
      response.writeHead(308, { location: path.replace(oldSlug, slug) });
      response.end();
      return;
    }
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ slug, items: [], streams: [] }));
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => api.close());
  const address = api.address();
  assert.ok(address && typeof address === "object");
  process.env["API_ORIGIN"] = "http://127.0.0.1:" + String(address.port);
  const server = new URL("../../build/server/index.js", import.meta.url);
  const build = (await import(server.href)) as ServerBuild;
  const handle = createRequestHandler(build, "production");
  for (const path of ["/kilpailut/" + oldSlug, "/en/kilpailut/" + oldSlug + "/video?tatami=1"]) {
    const response = await handle(new Request("http://localhost" + path));
    assert.equal(response.status, 308);
    assert.equal(response.headers.get("location"), path.replace(oldSlug, slug));
  }
});
