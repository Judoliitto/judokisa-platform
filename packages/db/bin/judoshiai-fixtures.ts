// Writes packages/db/seed/judoshiai/*/*.json again after a change in src/judoshiai-fixtures.ts:
// `node packages/db/bin/judoshiai-fixtures.ts`. A unit test checks that they are up to date.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { judoshiaiFixtures } from "../src/judoshiai-fixtures.ts";
import { readSeedFiles } from "../src/seed.ts";

const seedFolder = join(import.meta.dirname, "..", "seed");
const fixtures = judoshiaiFixtures(await readSeedFiles(seedFolder));
for (const [path, content] of fixtures) {
  const target = join(seedFolder, "judoshiai", path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}
console.log(`✓ JudoShiai fixtures: ${String(fixtures.size)} files written`);
