// The local file storage: private files under keys that can't leave its folder.
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { localFolder } from "../src/storage/local-folder.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("local file storage", () => {
  let parent = "";
  before(async () => (parent = await mkdtemp(join(tmpdir(), "judokisa-files-"))));
  after(() => rm(parent, { recursive: true, force: true }));

  it("keeps a file unchanged, for the owner only, until it is removed", async () => {
    const files = localFolder(join(parent, "kept"));
    assert.equal(await files.get("results/a/info.json"), null);
    await files.put("results/a/info.json", bytes("first"));
    await assert.rejects(files.put("results/a/info.json", bytes("second")));
    assert.deepEqual(
      Buffer.from((await files.get("results/a/info.json")) ?? []),
      Buffer.from("first"),
    );
    assert.equal((await stat(join(parent, "kept/results/a/info.json"))).mode & 0o777, 0o600);
    await files.remove("results/a/info.json");
    await files.remove("results/a/info.json");
    assert.equal(await files.get("results/a/info.json"), null);
  });

  it("refuses a key that isn't a path of plain names", async () => {
    const files = localFolder(join(parent, "keys"));
    for (const key of [
      "",
      "..",
      "../out",
      "a/../../out",
      "/etc/passwd",
      "a//b",
      "a/",
      ".hidden",
      "a\\b",
      "a\0b",
      "A/b",
      "a b",
      `${"a/".repeat(300)}a`,
    ]) {
      await assert.rejects(files.put(key, bytes("x")), TypeError, key);
      await assert.rejects(files.get(key), TypeError, key);
      assert.throws(() => files.remove(key), TypeError, key);
    }
    assert.deepEqual(await readdir(parent), ["kept"]);
  });
});
