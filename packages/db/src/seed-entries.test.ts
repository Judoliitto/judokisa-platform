import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { clubNames, firstNames, generateEntries, longNames, surnames } from "./seed-entries.ts";
import { readSeedFiles, readSeedSources, type SeedRow } from "./seed.ts";

const folder = join(import.meta.dirname, "..", "seed");
const rowsOf = (files: Awaited<ReturnType<typeof readSeedFiles>>, table: string): SeedRow[] =>
  files.filter((file) => file.table === table).flatMap((file) => file.rows);

describe("generated competitors (sample-data.md §2.7)", () => {
  it("uses only names and clubs that the specs give (hard rule 3)", async () => {
    const sources = await readSeedSources(join(import.meta.dirname, "..", "..", ".."));
    const names = [
      ...firstNames.men,
      ...firstNames.women,
      ...surnames,
      ...clubNames,
      ...longNames.flatMap(([, , , first, last, club]) => [`${first} ${last}`, club]),
    ];
    assert.deepEqual(
      names.filter((name) => !sources.includes(name)),
      [],
    );
  });

  it("fills every category to its count with distinct people, the same on every run", async () => {
    const files = await readSeedFiles(folder);
    const generated = generateEntries(files);
    assert.deepEqual(generateEntries(await readSeedFiles(folder)), generated);

    const all = [...files, ...generated];
    const entries = rowsOf(all, "entries").filter((row) => row["status"] === "registered");
    for (const category of rowsOf(files, "categories")) {
      const rows = entries.filter((row) => row["category_id"] === category["id"]);
      assert.equal(rows.length, category["registered_count"], String(category["id"]));
    }
    for (const competition of rowsOf(files, "competitions")) {
      const rows = entries.filter((row) => row["competition_id"] === competition["id"]);
      assert.equal(rows.length, competition["registered_count"], String(competition["id"]));
    }
    const names = rowsOf(all, "persons").map(
      (row) => `${String(row["first_name"])} ${String(row["last_name"])}`,
    );
    assert.equal(new Set(names).size, names.length);
  });

  it("gives everyone a weight class of the category and an age that fits it (BR-REG-024)", async () => {
    const files = await readSeedFiles(folder);
    const generated = generateEntries(files);
    const byId = (table: string) =>
      new Map(rowsOf([...files, ...generated], table).map((row) => [row["id"], row]));
    const [categories, competitions, persons] = [
      byId("categories"),
      byId("competitions"),
      byId("persons"),
    ];
    const weights = new Set(
      rowsOf(files, "category_weight_classes").map(
        (row) => `${String(row["category_id"])} ${String(row["label"])}`,
      ),
    );
    const entryOf = new Map(rowsOf(generated, "entries").map((row) => [row["id"], row]));
    for (const participant of rowsOf(generated, "entry_participants")) {
      const entry = entryOf.get(participant["entry_id"]);
      const person = persons.get(participant["person_id"]);
      const category = categories.get(entry?.["category_id"] ?? null);
      const competition = competitions.get(entry?.["competition_id"] ?? null);
      assert.ok(entry && person && category && competition);
      assert.ok(weights.has(`${String(category["id"])} ${String(entry["weight_class"])}`));
      const age =
        Number(String(competition["starts_on"]).slice(0, 4)) -
        Number(String(person["date_of_birth"]).slice(0, 4));
      assert.ok(age >= Number(category["min_age"]));
      assert.ok(category["max_age"] === null || age <= Number(category["max_age"]));
    }
  });
});
