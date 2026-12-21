// Renders the components in a jsdom document for keyboard, label and accessibility tests.
// Components are loaded through Vite, which compiles their TSX.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, afterEach } from "node:test";
import axe from "axe-core";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

const dom = new JSDOM("<!doctype html><html lang='fi'><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
// Before React and React Aria load: they look for a window when first evaluated.
for (const key of Object.getOwnPropertyNames(dom.window)) {
  if (!(key in globalThis)) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      get: () => (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
}
// Node has its own of these; React Aria must get the document's.
for (const key of [
  "window",
  "document",
  "navigator",
  "Event",
  "EventTarget",
  "CustomEvent",
] as const) {
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: key === "window" ? dom.window : dom.window[key],
  });
}
(globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;

const testing = await import("@testing-library/react");
const { userEvent } = await import("@testing-library/user-event");

const server = await createServer({
  root: fileURLToPath(new URL("../..", import.meta.url)),
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: "custom",
});

export const { createElement, createElement: h } = await import("react");
export const { render, screen, within, cleanup, waitFor, fireEvent, act } = testing;
export const { useState } = await import("react");
export const user = () => userEvent.setup({ document: dom.window.document });

/** The components of packages/ui, as an app imports them. */
export const ui = (await server.ssrLoadModule(
  fileURLToPath(new URL("../index.ts", import.meta.url)),
)) as typeof import("../index.ts");

afterEach(() => {
  testing.cleanup();
});
after(async () => {
  await server.close();
  dom.window.close();
});

/**
 * axe's WCAG 2.2 A and AA rules on the rendered page. Colour contrast needs a browser that
 * lays the page out; contrast.test.ts covers it (AC-UI-003).
 */
export async function assertAccessible() {
  const results = await axe.run(dom.window.document.body, {
    runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
    rules: { "color-contrast": { enabled: false } },
  });
  assert.deepEqual(
    results.violations.map(
      (violation) => `${violation.id}: ${violation.nodes.map((node) => node.html).join(", ")}`,
    ),
    [],
  );
}

/** The text of the elements that describe `element`. */
export function description(element: Element): string {
  return (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => dom.window.document.getElementById(id)?.textContent ?? `MISSING ${id}`)
    .join(" | ");
}
