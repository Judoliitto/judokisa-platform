// What the build gives the browser (`pnpm test` builds first): no texts in any script, so that a
// page loads only the files that it asks for.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const assets = new URL("../../build/client/assets/", import.meta.url);

const longTexts = (texts: object): string[] =>
  Object.values(texts).flatMap((value) =>
    typeof value === "string" ? (value.length >= 30 ? [value] : []) : longTexts(value as object),
  );

describe("the built website", () => {
  it("has no texts in its JavaScript", () => {
    const messages = new URL("messages/", import.meta.url);
    const texts = readdirSync(messages).flatMap((name) =>
      longTexts(JSON.parse(readFileSync(new URL(name, messages), "utf8")) as object),
    );
    assert.ok(texts.length > 500);
    const scripts = readdirSync(assets).filter((name) => name.endsWith(".js"));
    assert.ok(scripts.length > 0);
    for (const script of scripts) {
      const code = readFileSync(new URL(script, assets), "utf8");
      const found = texts.find((text) => code.includes(text));
      assert.equal(found, undefined, `${script} has a text`);
    }
  });
});
