import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

const COMMAND = join(import.meta.dirname, "check-files.ts");
const FIXTURES = join(import.meta.dirname, "..", "..", "db", "seed", "judoshiai");
/** Answers of the test server that are no fixture: broken files with a made-up name in them. */
const BROKEN: Readonly<Record<string, string>> = {
  "/not-json/matches.json": '[{"KOSKINEN": KOSKINEN',
  "/other-form/competitors.json": '[{"ix": "KOSKINEN"}]',
};

/** Without the right to write files: writing anything would end it with an error. */
const NO_WRITING = [
  "--no-warnings",
  "--permission",
  "--allow-fs-read=*",
  ...(process.allowedNodeEnvironmentFlags.has("--allow-net") ? ["--allow-net"] : []),
];

let server: Server;
let address = "";
let folder = "";
let requests = 0;

function run(args: string[], env: Record<string, string> = {}) {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !["CI", "GITHUB_ACTIONS", "NODE_OPTIONS", "NODE_TEST_CONTEXT"].includes(name),
    ),
  );
  return new Promise<{ code: unknown; lines: string[] }>((resolve) => {
    execFile(
      process.execPath,
      [...NO_WRITING, COMMAND, ...args],
      { cwd: folder, env: { ...inherited, TMPDIR: folder, ...env } },
      (error, stdout, stderr) => {
        resolve({ code: error ? error.code : 0, lines: (stdout + stderr).trim().split("\n") });
      },
    );
  });
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "check-files-"));
  server = createServer((request, response) => {
    requests += 1;
    const path = request.url ?? "";
    if (path.startsWith("/moved/")) {
      response.writeHead(302, { location: path.replace("/moved/", "/completed/") }).end();
      return;
    }
    const broken = BROKEN[path];
    const file = path.replace(/^\/(not-json|other-form)\//, "/completed/");
    (broken === undefined ? readFile(join(FIXTURES, file)) : Promise.resolve(broken)).then(
      (content) => response.end(content),
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

after(async () => {
  server.closeAllConnections();
  server.close();
  await rm(folder, { recursive: true });
});

/** Every text and longer number of the files, which the output may not have. */
async function valuesOf(name: string): Promise<Set<string>> {
  const values = new Set<string>();
  const collect = (value: unknown) => {
    if (typeof value === "string" && value.length > 2) values.add(value);
    else if (typeof value === "number" && value > 9999) values.add(String(value));
    else if (typeof value === "object" && value !== null) Object.values(value).forEach(collect);
  };
  for (const file of await readdir(join(FIXTURES, name))) {
    collect(JSON.parse(await readFile(join(FIXTURES, name, file), "utf8")));
  }
  return values;
}

describe("AC-RES-027: checking real files leaves nothing behind", () => {
  it("prints counts and error types, no value from the files, and writes nothing", async () => {
    const complete = await run([`${address}/completed`]);
    assert.equal(complete.code, 0, complete.lines.join("\n"));
    for (const line of [
      "classes: 5",
      "competitors: 27",
      "matches: 39",
      "placements: 25",
      "class finished knockout: 2",
    ]) {
      assert.ok(complete.lines.includes(line), line);
    }
    assert.ok(complete.lines.every((line) => !line.startsWith("warning")));

    const unknown = await run([`${address}/invalid-unknown-competitor/`]);
    assert.equal(unknown.code, 0);
    assert.ok(unknown.lines.includes("warning unknown_competitor: 1"));

    for (const [name, { lines }] of [
      ["completed", complete],
      ["invalid-unknown-competitor", unknown],
    ] as const) {
      const values = await valuesOf(name);
      assert.ok(values.size > 50);
      // The size of the files is the only number that could happen to be the same as a value.
      const output = lines.filter((line) => !line.startsWith("bytes: ")).join("\n");
      assert.deepEqual(
        [...values].filter((value) => output.includes(value)),
        [],
      );
      assert.ok(lines.every((line) => /^[\w /,]+(\.json)?: \d+$/.test(line)));
    }
    assert.deepEqual(await readdir(folder), []);
  });

  it("refused and broken files give error types only", async () => {
    const answers = [
      ["invalid-no-matches", "error file_missing matches.json: 1"],
      ["not-json", "error invalid_json matches.json: 1"],
      ["other-form", "error unexpected_form competitors.json: 1"],
    ] as const;
    for (const [name, expected] of answers) {
      const { code, lines } = await run([`${address}/${name}`]);
      assert.equal(code, 1);
      assert.match(lines[0] ?? "", /^bytes: \d+$/);
      assert.deepEqual(lines.slice(1), [expected]);
    }
    assert.deepEqual(await run([`${address}/moved`]), { code: 1, lines: ["failed: fetch_failed"] });
    for (const args of [[], ["KOSKINEN"], ["http://"]]) {
      assert.deepEqual(await run(args), { code: 1, lines: ["failed: address_missing"] });
    }
  });

  it("refuses to run in CI, before it reads anything", async () => {
    const earlier = requests;
    for (const env of [{ CI: "true" }, { GITHUB_ACTIONS: "true" }]) {
      const answer = await run([`${address}/completed`], env);
      assert.deepEqual(answer, { code: 1, lines: ["failed: refused_in_ci"] });
    }
    assert.equal(requests, earlier);
  });

  it("Q164: tells which way of counting gives the received places of the pools", async () => {
    // The same matches; the hall had the points 10, 1, 0 and 0, and then 100, 10, 1 and 0.
    const telling = async (name: string) =>
      (await run([`${address}/${name}`])).lines.filter((line) => line.startsWith("pool telling"));
    assert.deepEqual(await telling("trial-run"), [
      "pool telling 100/10/1/0 other, 10/1/0/0 same, all scores other: 1",
    ]);
    assert.deepEqual(await telling("trial-run-points"), [
      "pool telling 100/10/1/0 same, 10/1/0/0 other, all scores same: 1",
    ]);
  });
});
