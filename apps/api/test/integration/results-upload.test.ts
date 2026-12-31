// uploadResults and listResultsUploads on the seeded database, through the real sign-in and
// authorization layer (features/results-interface.md). "The files" are the folders of
// packages/db/seed/judoshiai, made for Savon Judo 2026. "Today" is 22.11.2026 unless told.
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type Clock,
  type TransactionRunner,
  type Tx,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { importResults } from "../../src/results/import.ts";
import { readResultFiles, RESULT_FILE_NAMES } from "../../src/results/read-files.ts";
import { routes } from "../../src/routes/index.ts";
import { localFolder } from "../../src/storage/local-folder.ts";
import type { FileStorage } from "../../src/storage/storage.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const fixtures = join(root, "packages/db/seed/judoshiai");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const account = {
  sanna: id(4100),
  mikko: id(4103),
  leena: id(4106),
  kaisa: id(4108),
  heidi: id(4110),
};
const SAVON = id(207);
let LAHTI = "";
let TALVIJUDO = "";
let ROVANIEMI = "";

const RESTORED = [
  "matches",
  "placements",
  "result_sets",
  "result_classes",
  "result_competitors",
  "competition_results",
  "results_uploads",
  "result_files",
  "audit_entries",
  "competitions",
];

let identity: LocalIdentity;
let folder = "";
let storage: FileStorage;
let logs: string[] = [];

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}
const count = async (table: string) =>
  Number((await query(`SELECT count(*) AS n FROM ${table}`))[0]?.["n"]);

type FileMap = Map<string, Uint8Array>;
/** The needed files of a folder, dated as the competition needs. */
async function files(name: string, date?: string): Promise<FileMap> {
  const content: FileMap = new Map();
  for (const file of await readdir(join(fixtures, name))) {
    if (RESULT_FILE_NAMES.includes(file)) {
      content.set(file, await readFile(join(fixtures, name, file)));
    }
  }
  if (date !== undefined) {
    const info = JSON.parse(new TextDecoder().decode(content.get("info.json"))) as object;
    content.set("info.json", new TextEncoder().encode(JSON.stringify({ ...info, date })));
  }
  return content;
}

interface Options {
  competitionId?: string;
  dryRun?: boolean;
  accept?: string[];
  ifMatch?: string | null;
  at?: Clock;
  transactions?: TransactionRunner;
  storage?: FileStorage | null;
  change?: (form: FormData) => void;
}

function send(
  accountId: string | null,
  method: string,
  path: string,
  body: FormData | string | null,
  options: Options = {},
) {
  const at = options.at ?? clock;
  const kept = options.storage === undefined ? storage : options.storage;
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(at),
      clock: at,
      db: db.pool(),
      identity,
      transactions: options.transactions ?? createTransactionRunner(db.pool()),
      ...(kept ? { files: kept } : {}),
    },
    logSink: (line) => logs.push(line),
  });
  return (async () => {
    const headers: Record<string, string> = {};
    if (accountId !== null)
      headers["authorization"] = `Bearer ${(await identity.signInAccount(accountId)).accessToken}`;
    if (typeof options.ifMatch === "string") headers["if-match"] = options.ifMatch;
    if (typeof body === "string") headers["content-type"] = "application/json";
    return app.request(`/api/v1${path}`, { method, headers, body });
  })();
}

const versionOf = async (competitionId: string) => {
  const [shown] = await query<{ id: string }>(
    "SELECT current_result_set_id AS id FROM competition_results WHERE competition_id = $1",
    [competitionId],
  );
  return `"${shown?.id ?? "none"}"`;
};

/** Publishes in place of what is shown now with the warning accepted, unless told otherwise. */
async function upload(accountId: string | null, content: FileMap, options: Options = {}) {
  const {
    competitionId = SAVON,
    dryRun = false,
    accept = ["unlinked_competitor"],
    change,
  } = options;
  const form = new FormData();
  for (const [name, bytes] of content) form.append("files", new Blob([Buffer.from(bytes)]), name);
  for (const code of accept) form.append("acceptedWarnings", code);
  change?.(form);
  const ifMatch =
    options.ifMatch === undefined && !dryRun ? await versionOf(competitionId) : options.ifMatch;
  const path = `/competitions/${competitionId}/results-uploads${dryRun ? "?dryRun=true" : ""}`;
  return send(accountId, "POST", path, form, {
    ...options,
    ...(ifMatch === undefined ? {} : { ifMatch }),
  });
}

interface Outcome {
  outcome: string;
  version: string;
  counts: Record<string, number>;
  warnings: unknown[];
  unlinkedCompetitors: { lastName: string }[];
}
async function outcomeOf(response: Response, status: number) {
  const text = await response.text();
  assert.equal(response.status, status, text);
  const body = JSON.parse(text) as Outcome;
  assert.equal(response.headers.get("etag"), body.version);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return body;
}
interface Problem {
  code: string;
  errors?: { pointer: string; code: string; params?: Record<string, unknown> }[];
}
async function problemOf(response: Response, status: number) {
  const text = await response.text();
  assert.equal(response.status, status, text);
  const { code, errors = [] } = JSON.parse(text) as Problem;
  return [
    code,
    ...errors.map((one) => [one.pointer, one.code, ...Object.values(one.params ?? {})]),
  ];
}

interface UploadList {
  items: {
    id: string;
    publishedBy: { name: string } | null;
    isShown: boolean;
    counts: unknown;
    warnings: unknown;
  }[];
  nextCursor: string | null;
  uploadState: string;
}
async function list(accountId: string, competitionId = SAVON, more = "", at = clock) {
  const response = await send(
    accountId,
    "GET",
    `/competitions/${competitionId}/results-uploads${more}`,
    null,
    { at },
  );
  const text = await response.text();
  assert.equal(response.status, 200, text);
  return JSON.parse(text) as UploadList;
}

const BRONZE_BEFORE = ["Oskari TERVAOJA", "Tuukka VAAHTERASALO"];
const BRONZE_AFTER = ["Aapo SAARIKOSKI", "Oskari TERVAOJA"];
const bronzes = async () =>
  (
    await query<{ name: string }>(
      `SELECT p.name_as_received AS name
         FROM competition_results s
         JOIN result_classes k ON k.result_set_id = s.current_result_set_id AND k.slug = 'p15-50'
         JOIN placements p ON p.result_class_id = k.id AND p.position = 3
        WHERE s.competition_id = $1 ORDER BY 1`,
      [SAVON],
    )
  ).map(({ name }) => name);

/** Every stored file, by its path in the folder. */
const storedFiles = async () =>
  (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .sort();

/** Everything that a refused upload must leave alone. */
const state = async () =>
  JSON.stringify([
    await storedFiles(),
    ...(await Promise.all(RESTORED.map((table) => query(`SELECT * FROM ${table} ORDER BY id`)))),
  ]);

/** Runs `step` before each write transaction, with its name. */
function interrupted(step: (name: string) => Promise<void> | void): TransactionRunner {
  const runner = createTransactionRunner(db.pool());
  return {
    write: async <T>(name: string, fn: (tx: Tx) => Promise<T>) => {
      await step(name);
      return runner.write(name, fn);
    },
  };
}

describe("results uploads", () => {
  before(async () => {
    const transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    await snapshotTables(db.pool(), RESTORED);
    identity = await localIdentity(clock, transactions);
    const named = async (name: string) => {
      const [row] = await query<{ id: string }>("SELECT id FROM competitions WHERE name = $1", [
        name,
      ]);
      assert.ok(row, name);
      return row.id;
    };
    LAHTI = await named("Lahden Marraskuun Judo 2026");
    TALVIJUDO = await named("Tampereen Talvijudo 2026");
    ROVANIEMI = await named("Rovaniemen Joulujudo 2026");
  });
  beforeEach(async () => {
    await restoreTables(db.pool(), RESTORED);
    folder = await mkdtemp(join(tmpdir(), "judokisa-uploads-"));
    storage = localFolder(folder);
    logs = [];
  });
  const folders: string[] = [];
  beforeEach(() => folders.push(folder));
  after(() => Promise.all(folders.map((one) => rm(one, { recursive: true, force: true }))));

  describe("AC-RES-012: who may upload", () => {
    const EVERYTHING = ["unlinked_competitor", "unmatched_class"];
    const lahti = (options: Options = {}) => ({
      competitionId: LAHTI,
      accept: EVERYTHING,
      ...options,
    });
    const setStatus = (status: string, competitionId = LAHTI) =>
      query("UPDATE competitions SET status = $1 WHERE id = $2", [status, competitionId]);

    it("the operator until the competition is completed, then Administrators", async () => {
      const [completed, corrected] = [
        await files("completed", "2026-11-22"),
        await files("corrected", "2026-11-22"),
      ];
      const first = await upload(account.mikko, completed, lahti());
      assert.equal((await outcomeOf(first, 201)).outcome, "published");

      assert.deepEqual(await problemOf(await upload(account.leena, corrected, lahti()), 403), [
        "forbidden",
      ]);
      for (const viewer of [account.leena, account.heidi]) {
        const seen = await list(viewer, LAHTI);
        assert.deepEqual(
          seen.items.map((one) => [one.publishedBy?.name, one.isShown]),
          [["Mikko Rantanen", true]],
        );
        assert.equal(seen.uploadState, "not_allowed");
      }
      assert.equal((await list(account.mikko, LAHTI)).uploadState, "open");

      await setStatus("completed");
      const before = await state();
      for (const dryRun of [false, true]) {
        const late = await upload(account.mikko, corrected, lahti({ dryRun }));
        assert.deepEqual(await problemOf(late, 403), ["forbidden"]);
      }
      assert.equal(await state(), before);
      const seen = await list(account.mikko, LAHTI);
      assert.deepEqual([seen.items.length, seen.uploadState], [1, "ended"]);

      assert.equal((await list(account.kaisa, LAHTI)).uploadState, "open");
      // Later than Mikko's: the history is in the order of the times.
      const later = testClock(new Date(clock.now().getTime() + 1000));
      await outcomeOf(await upload(account.kaisa, corrected, lahti({ at: later })), 201);
      assert.deepEqual(
        (await list(account.leena, LAHTI)).items.map((one) => [one.publishedBy?.name, one.isShown]),
        [
          ["Kaisa Nieminen", true],
          ["Mikko Rantanen", false],
        ],
      );
    });

    it("not before the first day, or for a draft or cancelled competition", async () => {
      const content = await files("completed", "2026-11-22");
      const refusedFor = async (accountId: string, options: Options) => {
        for (const dryRun of [false, true]) {
          const answer = await upload(accountId, content, { ...options, dryRun });
          assert.deepEqual(await problemOf(answer, 409), ["results_not_open"]);
        }
      };
      await refusedFor(account.kaisa, { competitionId: TALVIJUDO });
      await refusedFor(account.kaisa, { competitionId: ROVANIEMI });
      // The day changes in Finland, not in UTC.
      const eve = testClock(new Date("2026-11-21T23:59:59+02:00"));
      await refusedFor(account.mikko, lahti({ at: eve }));
      assert.equal((await list(account.mikko, LAHTI, "", eve)).uploadState, "not_open");
      const midnight = testClock(new Date("2026-11-22T00:00:00+02:00"));
      await outcomeOf(
        await upload(account.mikko, content, lahti({ at: midnight, dryRun: true })),
        200,
      );

      await setStatus("draft");
      await refusedFor(account.mikko, lahti());
      await setStatus("cancelled");
      await refusedFor(account.kaisa, lahti());
      assert.deepEqual(await problemOf(await upload(account.mikko, content, lahti()), 403), [
        "forbidden",
      ]);
      assert.deepEqual(await storedFiles(), []);
    });

    it("nobody else, and they can't tell if the competition exists", async () => {
      const content = await files("completed");
      for (const competitionId of [SAVON, id(299), "savon-judo-2026"]) {
        const path = `/competitions/${competitionId}/results-uploads`;
        // Mikko is the operator of another competition.
        for (const accountId of [account.sanna, account.mikko]) {
          assert.deepEqual(
            await problemOf(
              await upload(accountId, content, { competitionId, ifMatch: '"none"' }),
              404,
            ),
            ["not_found"],
          );
          assert.deepEqual(await problemOf(await send(accountId, "GET", path, null), 404), [
            "not_found",
          ]);
        }
        assert.deepEqual(
          await problemOf(await upload(null, content, { competitionId, ifMatch: '"none"' }), 401),
          ["unauthenticated"],
        );
        assert.deepEqual(await problemOf(await send(null, "GET", path, null), 401), [
          "unauthenticated",
        ]);
      }
      assert.deepEqual(
        await problemOf(
          await upload(account.kaisa, content, { competitionId: id(299), ifMatch: '"none"' }),
          404,
        ),
        ["not_found"],
      );
    });

    it("reads nothing from a caller who is not allowed", async () => {
      let isRead = false;
      const app = createApp({
        routes,
        services: {
          ...testIntegrations(clock),
          clock,
          db: db.pool(),
          identity,
          transactions: createTransactionRunner(db.pool()),
        },
        logSink: () => undefined,
      });
      const body = new ReadableStream(
        {
          pull: (controller) => {
            isRead = true;
            controller.close();
          },
        },
        { highWaterMark: 0 },
      );
      const { accessToken } = await identity.signInAccount(account.sanna);
      const request = new Request(`http://localhost/api/v1/competitions/${SAVON}/results-uploads`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "multipart/form-data; boundary=x",
        },
        body,
        duplex: "half",
      });
      assert.equal((await app.request(request)).status, 404);
      assert.equal(isRead, false);
    });

    it("the right is checked again when the results are to be shown", async () => {
      const content = await files("completed", "2026-11-22");
      for (const [accountId, status, answer] of [
        [account.mikko, "completed", [403, "forbidden"]],
        [account.kaisa, "cancelled", [409, "results_not_open"]],
      ] as const) {
        await setStatus("published");
        const transactions = interrupted(async (name) => {
          if (name === "results.publish") await setStatus(status);
        });
        const [statusCode, code] = answer;
        assert.deepEqual(
          await problemOf(await upload(accountId, content, lahti({ transactions })), statusCode),
          [code],
        );
        assert.deepEqual([await count("result_sets"), await count("result_files")], [0, 0]);
        assert.deepEqual(await storedFiles(), []);
      }
    });
  });

  describe("checking and publishing (BR-RES-018, BR-RES-026)", () => {
    const COUNTS = {
      classes: 5,
      competitors: 27,
      linkedCompetitors: 24,
      matches: 37,
      placements: 25,
    };
    const WARNINGS = [{ code: "unlinked_competitor", className: "T18-57", count: 3 }];

    it("a dry run tells what would be published, and keeps nothing", async () => {
      const before = await state();
      const checked = await outcomeOf(
        await upload(account.kaisa, await files("completed"), { dryRun: true }),
        200,
      );
      assert.deepEqual(
        {
          ...checked,
          unlinkedCompetitors: checked.unlinkedCompetitors.map((one) => one.lastName).sort(),
        },
        {
          outcome: "would_publish",
          version: '"none"',
          counts: COUNTS,
          warnings: WARNINGS,
          unlinkedCompetitors: ["HYVÖNEN", "KALLIO", "SAARINEN"],
        },
      );
      assert.deepEqual(Object.keys(checked.unlinkedCompetitors[0] ?? {}).sort(), [
        "className",
        "club",
        "firstName",
        "lastName",
      ]);
      assert.equal(await state(), before);
    });

    it("AC-RES-013: without every warning accepted it is 422; with them it replaces what the caller saw", async () => {
      const content = await files("completed");
      const before = await state();
      assert.deepEqual(await problemOf(await upload(account.kaisa, content, { accept: [] }), 422), [
        "warnings_not_accepted",
        ["/acceptedWarnings", "unlinked_competitor"],
      ]);
      assert.deepEqual(
        await problemOf(await upload(account.kaisa, content, { ifMatch: null }), 400),
        ["if_match_required"],
      );
      for (const ifMatch of [`"${id(1)}"`, "*", "none", "null"]) {
        const stale = await upload(account.kaisa, content, { ifMatch });
        assert.equal(stale.headers.get("etag"), '"none"');
        assert.deepEqual(await problemOf(stale, 412), ["version_mismatch"]);
      }
      assert.equal(await state(), before);

      const checked = await outcomeOf(await upload(account.kaisa, content, { dryRun: true }), 200);
      const published = await outcomeOf(
        await upload(account.kaisa, content, { ifMatch: checked.version }),
        201,
      );
      assert.equal(published.outcome, "published");
      assert.equal(published.version, await versionOf(SAVON));
      const { items, nextCursor } = await list(account.leena);
      assert.equal(nextCursor, null);
      assert.deepEqual(items, [
        {
          id: items[0]?.id,
          publishedAt: "2026-11-22T08:00:00.000Z",
          publishedBy: { name: "Kaisa Nieminen" },
          isShown: true,
          counts: COUNTS,
          warnings: WARNINGS,
        },
      ]);
      assert.deepEqual(
        await query(
          "SELECT entity_id, actor_account_id, via FROM audit_entries WHERE action = 'results_published'",
        ),
        [{ entity_id: items[0]?.id, actor_account_id: account.kaisa, via: "upload" }],
      );
    });

    it("without file storage, checks but doesn't publish", async () => {
      const content = await files("completed");
      await outcomeOf(await upload(account.kaisa, content, { dryRun: true, storage: null }), 200);
      assert.deepEqual(
        await problemOf(await upload(account.kaisa, content, { storage: null }), 503),
        ["service_unavailable"],
      );
    });

    it("lists page by page, newest first", async () => {
      for (const [index, name] of ["completed", "corrected"].entries()) {
        const at = testClock(new Date(clock.now().getTime() + index * 1000));
        await outcomeOf(await upload(account.kaisa, await files(name), { at }), 201);
      }
      const at = testClock(new Date(clock.now().getTime() + 5000));
      const first = await list(account.kaisa, SAVON, "?limit=1", at);
      assert.deepEqual(
        first.items.map((one) => one.isShown),
        [true],
      );
      const second = await list(
        account.kaisa,
        SAVON,
        `?limit=1&cursor=${String(first.nextCursor)}`,
        at,
      );
      assert.deepEqual(
        [second.items.map((one) => one.isShown), second.nextCursor],
        [[false], null],
      );
      const bad = await send(
        account.kaisa,
        "GET",
        `/competitions/${SAVON}/results-uploads?cursor=x`,
        null,
      );
      assert.deepEqual(await problemOf(bad, 400), ["malformed_request"]);
    });
  });

  describe("BR-RES-017: what is refused changes nothing and isn't kept", () => {
    const refusals = async (
      content: FileMap,
      options: Options,
      status: number,
      expected: unknown[],
    ) => {
      const before = await state();
      for (const dryRun of [true, false]) {
        const answer = await upload(account.kaisa, content, { ...options, dryRun });
        assert.deepEqual(await problemOf(answer, status), expected);
      }
      assert.equal(await state(), before);
      assert.doesNotMatch(logs.join("\n"), /KOSKINEN|Koskinen/);
    };

    it("files that can't be used", async () => {
      await outcomeOf(await upload(account.kaisa, await files("completed")), 201);
      await refusals(await files("invalid-no-matches"), {}, 422, [
        "results_files_refused",
        ["", "file_missing", "matches.json", null],
      ]);
      await refusals(await files("completed", "2026-10-18"), {}, 422, [
        "results_files_refused",
        ["", "wrong_date", "info.json", null],
      ]);
      const content = await files("completed");
      await refusals(new Map(content).set("matches.json", Buffer.from("KOSKINEN")), {}, 422, [
        "results_files_refused",
        ["", "invalid_json", "matches.json", null],
      ]);
      await refusals(
        new Map(content).set("competitors.json", Buffer.from('[{"last":"KOSKINEN"}]')),
        {},
        422,
        ["results_files_refused", ["", "unexpected_form", "competitors.json", 1]],
      );
    });

    it("files over 5 MB, whether or not the request itself is too long", async () => {
      for (const bytes of [5 * 1024 * 1024, 6 * 1024 * 1024]) {
        await refusals(new Map([["info.json", Buffer.alloc(bytes + 1, " ")]]), {}, 422, [
          "results_files_refused",
          ["", "files_too_large", null, null],
        ]);
      }
    });

    it("another form than ours, without repeating what was sent", async () => {
      const content = await files("completed");
      const add = (name: string) => (form: FormData) => {
        form.append("files", new Blob(["{}"]), name);
      };
      for (const name of [
        "Aino Koskinen.json",
        "../info.json",
        "a/info.json",
        "INFO.JSON",
        "medals.json",
        "",
      ]) {
        await refusals(content, { change: add(name) }, 422, [
          "validation_failed",
          ["/files/5", "unknown_file"],
        ]);
      }
      await refusals(content, { change: add("info.json") }, 422, [
        "validation_failed",
        ["/files/5", "duplicate"],
      ]);
      await refusals(
        content,
        {
          change: (form) => {
            form.append("files", "text");
          },
        },
        422,
        ["validation_failed", ["/files/5", "unknown_file"]],
      );
      await refusals(content, { accept: ["Koskinen"] }, 422, [
        "validation_failed",
        ["/acceptedWarnings/0", "invalid_value"],
      ]);
      await refusals(
        content,
        {
          change: (form) => {
            form.append("Koskinen", "x");
          },
        },
        422,
        ["unknown_field"],
      );
      await refusals(content, { accept: Array.from({ length: 30 }, () => "missing_class") }, 422, [
        "validation_failed",
        ["", "too_many_parts", 20],
      ]);
    });

    it("something else than a form", async () => {
      const path = `/competitions/${SAVON}/results-uploads?dryRun=true`;
      assert.deepEqual(await problemOf(await send(account.kaisa, "POST", path, "{}"), 415), [
        "unsupported_media_type",
      ]);
      assert.deepEqual(await problemOf(await send(account.kaisa, "POST", path, null), 415), [
        "unsupported_media_type",
      ]);
      const app = createApp({
        routes,
        services: {
          ...testIntegrations(clock),
          clock,
          db: db.pool(),
          identity,
          transactions: createTransactionRunner(db.pool()),
        },
        logSink: (line) => logs.push(line),
      });
      const { accessToken } = await identity.signInAccount(account.kaisa);
      for (const type of [
        "multipart/form-data; boundary=x",
        "multipart/form-data; charset=utf-8",
      ]) {
        const answer = await app.request(`/api/v1${path}`, {
          method: "POST",
          headers: { authorization: `Bearer ${accessToken}`, "content-type": type },
          body: "KOSKINEN",
        });
        assert.deepEqual(await problemOf(answer, 400), ["malformed_request"]);
      }
      assert.doesNotMatch(logs.join("\n"), /KOSKINEN/);
    });
  });

  describe("AC-RES-020: old or new, never both", () => {
    it("an upload that stops half-way shows nothing and leaves no files", async () => {
      await outcomeOf(await upload(account.kaisa, await files("completed")), 201);
      const before = await state();
      const corrected = await files("corrected");
      for (const point of [
        "results.store_files",
        "results.start",
        "results.write",
        "results.publish",
      ]) {
        const transactions = interrupted((name) => {
          if (name === point) throw new Error("stopped");
        });
        const answer = await upload(account.kaisa, corrected, { transactions });
        assert.deepEqual(await problemOf(answer, 500), ["internal_error"]);
        assert.equal(await state(), before, point);
      }
      let puts = 0;
      const failing: FileStorage = {
        ...storage,
        put: (key, content) => {
          puts += 1;
          return puts === 3 ? Promise.reject(new Error("full")) : storage.put(key, content);
        },
      };
      assert.equal((await upload(account.kaisa, corrected, { storage: failing })).status, 500);
      assert.equal(await state(), before);
      assert.deepEqual(await bronzes(), BRONZE_BEFORE);
    });

    it("files that couldn't be removed are removed by the next upload an hour later", async () => {
      const transactions = interrupted((name) => {
        if (name === "results.publish") throw new Error("stopped");
      });
      const stuck: FileStorage = { ...storage, remove: () => Promise.reject(new Error("offline")) };
      const content = await files("completed");
      assert.equal(
        (await upload(account.kaisa, content, { transactions, storage: stuck })).status,
        500,
      );
      assert.deepEqual([(await storedFiles()).length, await count("result_files")], [5, 1]);
      assert.match(logs.join("\n"), /results\.files_left/);

      // Another upload could still be running, so its files are left alone at first.
      const later = (minutes: number) => ({
        at: testClock(new Date(clock.now().getTime() + minutes * 60_000)),
      });
      await outcomeOf(await upload(account.kaisa, content, later(59)), 201);
      assert.deepEqual([(await storedFiles()).length, await count("result_files")], [10, 2]);
      await outcomeOf(await upload(account.kaisa, await files("corrected"), later(61)), 201);
      assert.equal((await storedFiles()).length, 10);
      assert.deepEqual(await query("SELECT 1 FROM result_files WHERE kept_at IS NULL"), []);
    });

    it("BR-RES-026: an upload doesn't keep files whose removal has started", async () => {
      const stuck: FileStorage = { ...storage, remove: () => Promise.reject(new Error("offline")) };
      // While Mikko's upload is about to publish, another one an hour later starts to remove it.
      const transactions = interrupted(async (name) => {
        if (name !== "results.publish") return;
        const at = testClock(new Date(clock.now().getTime() + 61 * 60_000));
        const other = await upload(account.kaisa, await files("completed"), { at, storage: stuck });
        assert.equal(other.status, 201);
      });
      const slow = await upload(account.mikko, await files("completed", "2026-11-22"), {
        competitionId: LAHTI,
        accept: ["unlinked_competitor", "unmatched_class"],
        transactions,
      });
      assert.equal(slow.status, 500);
      assert.deepEqual([await count("result_sets"), await count("result_files")], [1, 1]);
      assert.equal((await storedFiles()).length, 5);
      assert.deepEqual(await query("SELECT 1 FROM result_files WHERE kept_at IS NULL"), []);
    });

    it("stays published when only the answer to the last commit was lost", async () => {
      const runner = createTransactionRunner(db.pool());
      const transactions: TransactionRunner = {
        write: async (name, fn) => {
          const result = await runner.write(name, fn);
          if (name === "results.publish") throw new Error("connection lost");
          return result;
        },
      };
      const answer = await upload(account.kaisa, await files("completed"), { transactions });
      assert.equal(answer.status, 500);
      assert.deepEqual(await bronzes(), BRONZE_BEFORE);
      assert.equal((await storedFiles()).length, 5);
      assert.equal((await list(account.kaisa)).items[0]?.isShown, true);
    });

    it("of two people who publish at the same time, one gets 412", async () => {
      const [completed, corrected] = [await files("completed"), await files("corrected")];
      for (const earlier of [null, "trial-run"]) {
        await restoreTables(db.pool(), RESTORED);
        await rm(folder, { recursive: true, force: true });
        const accept = [
          "unlinked_competitor",
          "unmatched_class",
          "missing_class",
          "unfinished_class",
          "date_unreadable",
          "placements_disagree",
          "unknown_competitor",
        ];
        if (earlier)
          await outcomeOf(
            await upload(account.kaisa, await files(earlier, "2026-10-17"), { accept }),
            201,
          );
        const ifMatch = await versionOf(SAVON);
        const answers = await Promise.all([
          upload(account.kaisa, completed, { ifMatch, accept }),
          upload(account.kaisa, corrected, { ifMatch, accept }),
        ]);
        assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 412]);
        const [won, lost] = answers[0].status === 201 ? answers : [answers[1], answers[0]];
        assert.deepEqual(await bronzes(), won === answers[0] ? BRONZE_BEFORE : BRONZE_AFTER);
        assert.equal(lost.headers.get("etag"), (await outcomeOf(won, 201)).version);
        assert.equal(await count("result_sets"), 1);
        // Only published files are kept.
        assert.equal((await storedFiles()).length, earlier ? 10 : 5);
        assert.equal(await count("result_files"), earlier ? 2 : 1);
      }
    });
  });

  it("AC-RES-021: the same files again change nothing, and an earlier version is shown again", async () => {
    const [completed, corrected] = [await files("completed"), await files("corrected")];
    const first = await outcomeOf(await upload(account.kaisa, completed), 201);
    const before = await state();
    // Also when the answer to the first try was lost, and without accepting anything.
    for (const options of [{}, { ifMatch: '"none"', accept: [] }, { dryRun: true }]) {
      const again = await outcomeOf(await upload(account.kaisa, completed, options), 200);
      assert.deepEqual([again.outcome, again.version], ["unchanged", first.version]);
    }
    assert.equal(await state(), before);

    await outcomeOf(await upload(account.kaisa, corrected), 201);
    assert.deepEqual(await bronzes(), BRONZE_AFTER);
    const at = testClock(new Date(clock.now().getTime() + 1000));
    await outcomeOf(await upload(account.kaisa, completed, { at }), 201);
    assert.deepEqual(await bronzes(), BRONZE_BEFORE);
    assert.deepEqual(
      (await list(account.kaisa)).items.map((one) => one.isShown),
      [true, false],
    );
    // Every published upload keeps its files, and the audit log every time.
    assert.equal((await storedFiles()).length, 15);
    assert.equal(
      (await query("SELECT 1 FROM audit_entries WHERE action = 'results_published'")).length,
      3,
    );
  });

  it("AC-RES-022: results can be rebuilt from the kept files, which no address gives", async () => {
    const content = await files("completed");
    await outcomeOf(await upload(account.kaisa, content), 201);
    const results = async () =>
      JSON.stringify(
        await Promise.all([
          query(
            `SELECT k.slug, k.structure, k.status, p.position, p.name_as_received, p.club_as_received, p.entry_id, p.person_id
               FROM placements p JOIN result_classes k ON k.id = p.result_class_id
              WHERE p.competition_id = $1 ORDER BY 1, 4, 5`,
            [SAVON],
          ),
          query(
            `SELECT source_key, phase, pool, round, slot, winner, win_reason, duration_s, golden_score,
                    contestant1_person_id, contestant1_name_as_received, contestant2_person_id,
                    contestant2_name_as_received
               FROM matches WHERE competition_id = $1 ORDER BY 1`,
            [SAVON],
          ),
        ]),
      );
    const before = await results();

    const [row] = await query<{ key: string }>("SELECT storage_key AS key FROM results_uploads");
    assert.ok(row);
    const kept: FileMap = new Map();
    for (const name of RESULT_FILE_NAMES) {
      const bytes = await storage.get(`${row.key}/${name}`);
      assert.ok(bytes, name);
      assert.ok(Buffer.from(content.get(name) ?? []).equals(bytes), "unchanged");
      kept.set(name, bytes);
    }

    for (const table of ["matches", "placements", "competition_results"]) {
      await query(`DELETE FROM ${table} WHERE competition_id = $1`, [SAVON]);
    }
    assert.notEqual(await results(), before);
    const read = await readResultFiles(db.pool(), SAVON, kept);
    assert.ok(read?.ok);
    const { outcome } = await importResults(
      {
        db: db.pool(),
        transactions: createTransactionRunner(db.pool()),
        clock,
        log: createLogger({ sink: () => undefined }),
      },
      {
        competitionId: SAVON,
        results: read.results,
        warnings: read.warnings,
        replaces: null,
        acceptedWarnings: ["unlinked_competitor"],
        uploadedByAccountId: null,
        via: "rebuild",
      },
    );
    assert.equal(outcome, "published");
    assert.equal(await results(), before);
    assert.deepEqual(await query("SELECT storage_key AS key FROM results_uploads"), [row]);

    const uploads = `/competitions/${SAVON}/results-uploads`;
    const listed = await send(account.kaisa, "GET", uploads, null);
    assert.ok(!(await listed.text()).includes(row.key));
    const [upload_] = (await list(account.kaisa)).items;
    for (const path of [
      `${uploads}/${String(upload_?.id)}`,
      `/files/${row.key}/info.json`,
      `/${row.key}/info.json`,
    ]) {
      assert.equal((await send(account.kaisa, "GET", path, null)).status, 404);
    }
  });

  it("logs counts, codes and IDs only", async () => {
    await outcomeOf(await upload(account.kaisa, await files("completed")), 201);
    const all = logs.join("\n");
    assert.match(all, /results\.published/);
    assert.doesNotMatch(all, /rejectedFields|KOSKINEN|Seinäjoen|info\.json|judokisa-uploads/);
    const withoutTimestamps = logs.map((line) => {
      const entry = JSON.parse(line) as Record<string, unknown>;
      assert.match(String(entry["time"]), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      delete entry["time"];
      return JSON.stringify(entry);
    });
    assert.doesNotMatch(withoutTimestamps.join("\n"), /T18/);
  });
});
