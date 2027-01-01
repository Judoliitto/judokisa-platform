// Reads the route list of the production build, which `pnpm test` makes first.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { pageScripts, type RouteList } from "./page-scripts.ts";

const client = fileURLToPath(new URL("../../build/client", import.meta.url));
const file = readdirSync(`${client}/assets`).find((name) => name.startsWith("manifest-"));
assert.ok(file, "the build has a route list");
const script = readFileSync(`${client}/assets/${file}`, "utf8");
const list = JSON.parse(
  script.slice(script.indexOf("{"), script.lastIndexOf("}") + 1),
) as RouteList;
const importsOf = (id: string) => list.routes[id]?.imports ?? [];

describe("the scripts of a page that is being opened", () => {
  for (const pathname of [
    "/kilpailut/pohjoisen-judokisat-2027/kilpailijat",
    "/en/kilpailut/pohjoisen-judokisat-2027/kilpailijat",
  ]) {
    it(`has every file that the page and the pages around it import: ${pathname}`, () => {
      const scripts = pageScripts(list, pathname);
      const page = importsOf("routes/competition-competitors");
      assert.ok(page.length > 0);
      for (const name of [...page, ...importsOf("routes/competition")]) {
        assert.ok(scripts.includes(name), name);
      }
      for (const name of scripts) assert.ok(existsSync(client + name), name);
    });
  }

  it("has no file of another page", () => {
    const calendar = pageScripts(list, "/");
    const others = importsOf("routes/competition-competitors");
    assert.ok(others.some((name) => !calendar.includes(name)));
    assert.ok(importsOf("routes/home").every((name) => calendar.includes(name)));
  });
});
