import { strict as assert } from "node:assert";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer, type ViteDevServer } from "vite";

const uiRoot = fileURLToPath(new URL("..", import.meta.url));

let server: ViteDevServer;
let Button: typeof import("./Button.tsx").Button;
before(async () => {
  server = await createServer({
    root: uiRoot,
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    appType: "custom",
  });
  ({ Button } = await server.ssrLoadModule(
    fileURLToPath(new URL("./Button.tsx", import.meta.url)),
  ));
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
