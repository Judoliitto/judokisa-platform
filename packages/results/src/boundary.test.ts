import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, it } from "node:test";

const REPOSITORY = join(import.meta.dirname, "..", "..", "..");
const ADAPTER = join("packages", "results", "src", "judoshiai");
/** Where files are taken in: the only code that may import the adapter (AC-RES-024). */
const MAY_IMPORT: readonly string[] = [
  join("apps", "api", "src", "results", "read-files.ts"),
  join("packages", "results", "bin", "check-files.ts"),
];

async function sourcesIn(folder: string): Promise<{ path: string; text: string }[]> {
  const names = (await readdir(join(REPOSITORY, folder), { recursive: true })).filter(
    (name) => /\.tsx?$/.test(name) && !name.includes("node_modules"),
  );
  return Promise.all(
    names.map(async (name) => {
      const path = relative(REPOSITORY, join(REPOSITORY, folder, name));
      return { path, text: await readFile(join(REPOSITORY, path), "utf8") };
    }),
  );
}

const imported = (text: string) =>
  [...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((found) => found[1] ?? "");

describe("BR-RES-029: JudoShiai stays in its adapter", () => {
  it("nothing else in this package imports the adapter or knows of JudoShiai", async () => {
    const own = (await sourcesIn(join("packages", "results", "src"))).filter(
      ({ path }) => !path.startsWith(ADAPTER) && !path.endsWith(".test.ts"),
    );
    assert.ok(own.length >= 6);
    for (const { path, text } of own) {
      assert.deepEqual(
        imported(text).filter((name) => /judoshiai/i.test(name)),
        [],
        path,
      );
      // Only the name of the source is neutral (results-interface.md §3.1).
      assert.doesNotMatch(text.replaceAll('"judoshiai_files"', ""), /judoshiai/i, path);
    }
  });

  it("nothing else in the repository imports the adapter, except where files are taken in", async () => {
    const all = [...(await sourcesIn("apps")), ...(await sourcesIn("packages"))];
    const importing = all
      .filter(({ path }) => !path.startsWith(ADAPTER))
      .filter(({ text }) => imported(text).some((name) => /results\/(src\/)?judoshiai/.test(name)))
      .map(({ path }) => path);
    assert.deepEqual(importing.sort(), [...MAY_IMPORT].sort());
  });
});
