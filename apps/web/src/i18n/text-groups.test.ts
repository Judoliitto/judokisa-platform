import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { TEXT_GROUPS, textGroups, type TextGroup } from "./text-groups.ts";

const src = fileURLToPath(new URL("..", import.meta.url));
const messages = (name: string) =>
  JSON.parse(readFileSync(resolve(src, "i18n/messages", name), "utf8")) as object;

function keys(texts: object, prefix = ""): string[] {
  return Object.entries(texts).flatMap(([key, value]) =>
    typeof value === "string" ? [prefix + key] : keys(value as object, `${prefix}${key}.`),
  );
}

/** The keys of each group, by its file's name. */
const groupKeys = new Map<TextGroup, string[]>(
  TEXT_GROUPS.map((group) => [
    group,
    keys(messages(group === "base" ? "fi.json" : `fi.${group}.json`)),
  ]),
);

/** A source file and everything that it imports from the site, types aside. */
function closure(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const code = readFileSync(file, "utf8");
  for (const [, path = ""] of code.matchAll(
    /^(?:import|export)\s+(?!type\b)[^;]*?from\s+"(\.[^"]+)"/gms,
  )) {
    const base = resolve(dirname(file), path);
    const found = [".ts", ".tsx"].map((end) => base + end).find((name) => existsSync(name));
    if (found) closure(found, seen);
  }
  return seen;
}

/** The namespaces and keys that a file names, as far as they can be read from its code. */
function used(file: string): string[] {
  const code = readFileSync(file, "utf8");
  return [...code.matchAll(/(?:useTranslations\(|\bt\w*\()\s*["`]([\w.]+)/g)].map(([, name = ""]) =>
    name.replace(/\.$/, ""),
  );
}

/** Whether a namespace or key is in a group's texts. */
const has = (group: TextGroup, name: string) =>
  (groupKeys.get(group) ?? []).some((key) => key === name || key.startsWith(`${name}.`));

/** The addresses of routes.ts by route file, with each parameter filled in. */
const routes = [
  ...readFileSync(resolve(src, "routes.ts"), "utf8").matchAll(
    /(?:route\("([^"]+)",\s*|index\()"(routes\/[\w-]+\.tsx)"/g,
  ),
].map(([, path = "", file = ""]) => ({ path, file }));

/** A route's whole address: a child's is under its parent's, which comes before it. */
function addresses(): { address: string; file: string }[] {
  const parents: Record<string, string> = {
    competition: "kilpailut/x",
    "manage-competition": "hallinta/kilpailut/x",
  };
  const children: Record<string, RegExp> = {
    competition: /routes\/competition-/,
    "manage-competition": /routes\/manage-(?!competition)/,
  };
  return routes
    .filter(({ path }) => path !== ":lang?")
    .map(({ path, file }) => {
      const parent = Object.keys(parents).find((name) => children[name]?.test(file));
      const full = [parent && parents[parent], path].filter(Boolean).join("/");
      return { address: `/${full.replace(/:\w+\??/g, "x")}`, file };
    });
}

describe("the texts of a page", () => {
  it("are only the base texts on public pages", () => {
    const publicPages = [
      "/",
      "/kilpailut/x",
      "/kilpailut/x/kilpailijat",
      "/kilpailut/x/video",
      "/kilpailut/x/tulokset",
      "/kilpailut/x/tulokset/t18-57",
      "/kilpailijat/x",
      "/seurat",
      "/haku",
      "/kirjaudu",
      "/api-docs",
    ];
    for (const path of publicPages) {
      assert.deepEqual(textGroups(path), ["base"], path);
      assert.deepEqual(textGroups(`/en${path}`), ["base"], `/en${path}`);
    }
  });

  it("are found however the address is written", () => {
    assert.deepEqual(textGroups("/en/Yllapito/"), ["base", "admin"]);
    assert.deepEqual(textGroups("/%68allinta/kilpailut"), ["base", "manage"]);
    assert.deepEqual(textGroups("/en/omat"), ["base", "manage"]);
    assert.deepEqual(textGroups("/omat/tiedot"), ["base"]);
  });

  it("have no manager, admin or catalogue texts among the base texts, but the menu's", () => {
    const others = (groupKeys.get("base") ?? []).filter((key) =>
      /^(manage|admin|devUi)\./.test(key),
    );
    for (const key of others) assert.match(key, /^manage\.shell\.(roles|status|conflict)\./);
  });

  it("have the same keys in each language's files", () => {
    const files = readdirSync(resolve(src, "i18n/messages"));
    for (const file of files.filter((name) => name.startsWith("fi."))) {
      const english = file.replace("fi.", "en.");
      assert.deepEqual(keys(messages(english)).sort(), keys(messages(file)).sort(), file);
    }
  });

  it("cover everything that the page's components use", () => {
    const frame = closure(resolve(src, "root.tsx"));
    const missing: string[] = [];
    for (const { address, file } of addresses()) {
      const files = new Set([...frame, ...closure(resolve(src, file))]);
      // The frame draws the administration's tabs only in that section.
      if (!address.startsWith("/yllapito") && !address.startsWith("/_dev"))
        files.delete(resolve(src, "components/admin/AdminTabs.tsx"));
      const groups = textGroups(address);
      for (const each of files) {
        for (const name of used(each)) {
          const owners = TEXT_GROUPS.filter((group) => has(group, name));
          if (owners.length > 0 && !owners.some((group) => groups.includes(group)))
            missing.push(`${address}: "${name}" (${relative(src, each)})`);
        }
      }
    }
    assert.deepEqual(missing, []);
  });
});
