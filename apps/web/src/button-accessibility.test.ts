import { strict as assert } from "node:assert";
import { after, before, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer;
let Button: typeof import("@judokisa/ui").Button;
before(async () => {
  server = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: "custom",
  });
  ({ Button } = await server.ssrLoadModule("../../packages/ui/src/Button.tsx"));
});
after(async () => server.close());

test("button description preserves an explicit accessible label", () => {
  const html = renderToStaticMarkup(
    createElement(Button, { "aria-label": "X", description: "Y", children: "Z" }),
  );
  assert.match(html, /aria-label="X"/);
  assert.doesNotMatch(html, /aria-labelledby=/);
});

test("button description retains caller description references", () => {
  const html = renderToStaticMarkup(
    createElement(Button, { "aria-describedby": "external", description: "Y", children: "Z" }),
  );
  const descriptionId = html.match(/id="([^"]+-description)"/)?.[1];
  assert.ok(descriptionId);
  assert.ok(html.includes(`aria-describedby="external ${descriptionId}"`));
});

test("button description identifies the visible label by default", () => {
  const html = renderToStaticMarkup(createElement(Button, { description: "Y", children: "Z" }));
  const labelId = html.match(/id="([^"]+-label)"/)?.[1];
  assert.ok(labelId);
  assert.ok(html.includes(`aria-labelledby="${labelId}"`));
});
