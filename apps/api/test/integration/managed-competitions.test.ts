// The competitions a signed-in manager manages, against real PostgreSQL with the repository's
// migrations and seed (sample-data.md §1–2), signed in as seeded personas through the local
// identity service (slice 2). "Today" is Sunday 22.11.2026 (features/competitions.md §7).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import {
  type TransactionRunner,
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
} from "@judokisa/db";
import { removeGeneratedEntries, throwAwayDatabase } from "@judokisa/db/testing";
import type { ManagedCompetition } from "../../src/competitions/management.ts";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "..", "..", "..", "..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const LEENA = "0193a5c0-0000-7000-8000-000000004106"; // Competition Manager of Espoon Kevätjudo 2027
const HEIDI = "0193a5c0-0000-7000-8000-000000004110"; // Competition Responsible of Espoon Kevätjudo 2027
const ADMIN = "0193a5c0-0000-7000-8000-000000004108"; // Administrator
const SANNA = "0193a5c0-0000-7000-8000-000000004100"; // Video Operator of Lahden Marraskuun Judo 2026
const JARI = "0193a5c0-0000-7000-8000-000000004105"; // referee, no competition role
const LAHTI = "0193a5c0-0000-7000-8000-000000000201";
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";

interface Item {
  id: string;
  slug: string;
  name: string;
  status: string;
  registrationState: string;
}
interface Page {
  items: Item[];
  nextCursor: string | null;
}

let identity: LocalIdentity;
let transactions: TransactionRunner;
function app() {
  return createApp({
    routes,
    services: { ...testIntegrations(clock), clock, db: db.pool(), identity, transactions },
    logSink: () => undefined,
  });
}
async function tokenFor(accountId: string): Promise<string> {
  return (await identity.signInAccount(accountId)).accessToken;
}
async function get(path: string, token?: string): Promise<Response> {
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  return app().request(`/api/v1${path}`, { headers });
}
async function managed(token: string, query = ""): Promise<Page> {
  const response = await get(`/manage/competitions${query}`, token);
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return (await response.json()) as Page;
}
const names = (page: Page) => page.items.map((item) => item.name);

describe("management reads on the seeded database", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    // Which categories have entries is compared below: keep to the named sample entries.
    await removeGeneratedEntries(db.pool());
    identity = await localIdentity(clock, transactions);
  });

  describe("AC-CMP-001 — Drafts are not public", () => {
    it("AC-CMP-001: Leena Virtanen sees the draft Espoon Kevätjudo 2027 among her managed competitions", async () => {
      const page = await managed(await tokenFor(LEENA));
      assert.deepEqual(names(page).sort(), [
        "Espoon Kevätjudo 2027",
        "Lahden Marraskuun Judo 2026",
        "Rovaniemen Joulujudo 2026",
      ]);
      assert.deepEqual(names(await managed(await tokenFor(LEENA), "?when=past")), [
        "Savon Judo 2026",
      ]);
      const espoo = page.items.find((item) => item.id === ESPOO);
      assert.ok(espoo);
      assert.equal(espoo.id, ESPOO);
      assert.equal(espoo.status, "draft");
      assert.equal(espoo.registrationState, "closed");
      assert.equal(page.nextCursor, null);
    });

    it("AC-CMP-001: signed in as Leena, the public calendar and the competition page still hide it", async () => {
      const token = await tokenFor(LEENA);
      const calendar = (await (await get("/competitions?limit=200", token)).json()) as Page;
      assert.ok(!names(calendar).includes("Espoon Kevätjudo 2027"));
      for (const key of [ESPOO, "espoon-kevatjudo-2027"]) {
        assert.equal((await get(`/competitions/${key}`, token)).status, 404);
      }
    });

    it("AC-CMP-001: a visitor who is not signed in cannot list managed competitions", async () => {
      const response = await get("/manage/competitions");
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("content-type"), "application/problem+json");
    });
  });

  it("the list holds only competitions on whose staff the caller holds a role", async () => {
    // Heidi is Competition Responsible of the draft and of Lahden Marraskuun Judo 2026, and of nothing else.
    assert.deepEqual(names(await managed(await tokenFor(HEIDI))).sort(), [
      "Espoon Kevätjudo 2027",
      "Lahden Marraskuun Judo 2026",
    ]);
  });

  it("a signed-in caller who manages no competition gets 404", async () => {
    const response = await get("/manage/competitions", await tokenFor(JARI));
    assert.equal(response.status, 404);
  });

  it("an Administrator lists every competition, drafts and public ones alike", async () => {
    const token = await tokenFor(ADMIN);
    const upcoming = await managed(token, "?limit=200");
    assert.ok(names(upcoming).includes("Espoon Kevätjudo 2027"));
    assert.ok(names(upcoming).includes("Tampereen Talvijudo 2026"));
    const drafts = await managed(token, "?status=draft&limit=200");
    assert.ok(drafts.items.length > 0);
    assert.ok(drafts.items.every((item) => item.status === "draft"));
    // Newest first. Those before Savon Judo 2026 are Aino's record (sample-data.md §6).
    assert.deepEqual(names(await managed(token, "?when=past")), [
      "Turun Syysjudo 2026 (testi: tulokset)",
      "Savon Judo 2026",
      "Espoon Kevätjudo 2026",
      "Savon Judo 2025",
      "Pohjanmaan Kevätjudo 2025",
      "Tampereen Talvijudo 2024",
      "Vaasan Syysjudo 2024",
      "Pohjanmaan Kevätjudo 2024",
    ]);
  });

  describe("staff=me narrows the list to the caller's own staff roles (issue 323)", () => {
    const both = async (accountId: string) => {
      const token = await tokenFor(accountId);
      return [
        ...names(await managed(token, "?staff=me&limit=200")),
        ...names(await managed(token, "?staff=me&when=past&limit=200")),
      ].sort();
    };

    it("Leena Virtanen sees her four competitions", async () => {
      assert.deepEqual(await both(LEENA), [
        "Espoon Kevätjudo 2027",
        "Lahden Marraskuun Judo 2026",
        "Rovaniemen Joulujudo 2026",
        "Savon Judo 2026",
      ]);
    });

    it("Kaisa Nieminen, Administrator, sees only those she is staff of, and every one without it", async () => {
      const token = await tokenFor(ADMIN);
      assert.deepEqual(await both(ADMIN), []);
      // In the test database only (sample-data.md §1.2).
      await transactions.write("test.setup", async (tx) => {
        await tx.query(
          `INSERT INTO competition_staff (id, competition_id, account_id, role)
           VALUES ($1, $2, $3, 'competition_manager')`,
          ["0193a5c0-0000-7000-8000-00000000f323", ESPOO, ADMIN],
        );
      });
      try {
        assert.deepEqual(await both(ADMIN), ["Espoon Kevätjudo 2027"]);
        const every = names(await managed(token, "?limit=200"));
        assert.ok(every.includes("Espoon Kevätjudo 2027"));
        assert.ok(every.includes("Tampereen Talvijudo 2026"));
      } finally {
        await transactions.write("test.cleanup", async (tx) => {
          await tx.query("DELETE FROM competition_staff WHERE id = $1", [
            "0193a5c0-0000-7000-8000-00000000f323",
          ]);
        });
      }
    });

    it("combines with status and paging, and refuses any other value", async () => {
      const token = await tokenFor(LEENA);
      assert.deepEqual(names(await managed(token, "?staff=me&status=draft")), [
        "Espoon Kevätjudo 2027",
      ]);
      const first = await managed(token, "?staff=me&limit=1");
      assert.ok(first.nextCursor);
      const second = await managed(token, `?staff=me&limit=1&cursor=${first.nextCursor}`);
      assert.equal(second.items.length, 1);
      assert.notEqual(second.items[0]?.id, first.items[0]?.id);
      assert.equal((await get("/manage/competitions?staff=all", token)).status, 400);
      assert.equal((await get("/manage/competitions?staff=me&staff=me", token)).status, 400);
      assert.equal((await get("/manage/competitions?staff=me", await tokenFor(JARI))).status, 404);
    });
  });

  it("a crafted cursor with a date that does not exist, or a bad ID, is a 400", async () => {
    const token = await tokenFor(ADMIN);
    const craft = (startsOn: string, name: string, id: string) =>
      Buffer.from(JSON.stringify(["upcoming", startsOn, name, id, clock.now().getTime()])).toString(
        "base64url",
      );
    const id = "0193a5c0-0000-7000-8000-000000000202";
    for (const cursor of [
      craft("2026-02-30", "Tampereen Talvijudo 2026", id),
      craft("2026-12-12", "Tampereen Talvijudo 2026", "-".repeat(36)),
      craft("2026-12-12", "Tampereen\u0000Talvijudo", id),
    ]) {
      const response = await get(`/manage/competitions?cursor=${cursor}`, token);
      assert.equal(response.status, 400, cursor);
    }
  });

  it("paging with a cursor from a real page still works", async () => {
    const token = await tokenFor(ADMIN);
    const first = await managed(token, "?when=upcoming&limit=1");
    assert.ok(first.nextCursor);
    const second = await managed(token, `?when=upcoming&limit=1&cursor=${first.nextCursor}`);
    assert.equal(second.items.length, 1);
    assert.notEqual(second.items[0]?.id, first.items[0]?.id);
  });

  it("filters by status and refuses an unknown one", async () => {
    const token = await tokenFor(LEENA);
    assert.deepEqual(names(await managed(token, "?status=draft")), ["Espoon Kevätjudo 2027"]);
    assert.deepEqual(names(await managed(token, "?status=published")), [
      "Lahden Marraskuun Judo 2026",
    ]);
    assert.equal((await get("/manage/competitions?status=open", token)).status, 400);
  });

  it("getManagedCompetition applies the same scope as the list and accepts only IDs", async () => {
    const path = "/manage/competitions/";
    assert.equal((await get(path + ESPOO)).status, 401);
    assert.equal((await get(path + ESPOO, await tokenFor(SANNA))).status, 404);
    assert.equal((await get(path + ESPOO, await tokenFor(HEIDI))).status, 200);
    const leena = await tokenFor(LEENA);
    const admin = await tokenFor(ADMIN);
    const all = [...(await managed(admin)).items, ...(await managed(admin, "?when=past")).items];
    const own = new Set(
      [...(await managed(leena)).items, ...(await managed(leena, "?when=past")).items].map(
        ({ id }) => id,
      ),
    );
    assert.equal(own.size, 4);
    for (const { id } of all) {
      assert.equal((await get(path + id, leena)).status, own.has(id) ? 200 : 404);
      assert.equal((await get(path + id, admin)).status, 200);
    }
    for (const key of ["espoon-kevatjudo-2027", LEENA]) {
      assert.equal((await get(path + key, admin)).status, 404);
    }
  });

  it("getManagedCompetition gives the caller's rights over the entries (BR-REG-101, BR-REG-103, BR-REG-104)", async () => {
    const rights = async (accountId: string, id: string) => {
      const response = await get("/manage/competitions/" + id, await tokenFor(accountId));
      assert.equal(response.status, 200);
      return ((await response.json()) as { entryRights: unknown }).entryRights;
    };
    const every = { canView: true, canEdit: true, canPromote: true, canExceedCapacity: true };
    assert.deepEqual(await rights(ADMIN, LAHTI), every);
    assert.deepEqual(await rights(LEENA, LAHTI), every);
    assert.deepEqual(await rights(HEIDI, LAHTI), { ...every, canExceedCapacity: false });
    // A Video Operator opens the management pages, but has no rights over the entries.
    assert.deepEqual(await rights(SANNA, LAHTI), {
      canView: false,
      canEdit: false,
      canPromote: false,
      canExceedCapacity: false,
    });
  });

  it("returns a private, versioned draft with its ordered setup and missing requirements", async () => {
    const options = [
      { fi: "1", en: "1" },
      { fi: "2", en: "2" },
    ];
    await transactions.write("test.setup", async (tx) => {
      await tx.query(
        `INSERT INTO competition_referee_needs
        (id, competition_id, min_license_level, min_count, created_at, updated_at)
       VALUES ($1, $2, 'A', 2, $3, $3)`,
        ["0193a5c0-0000-7000-8000-000000000501", ESPOO, clock.now()],
      );
      await tx.query(
        `INSERT INTO extra_field_definitions
         (id, competition_id, key, label_fi, label_en, type, options, required, position, created_at, updated_at)
       VALUES ($1, $2, 'tatami', 'Tatami', 'Tatami', 'select', $3, false, 1, $4, $4)`,
        ["0193a5c0-0000-7000-8000-000000000502", ESPOO, JSON.stringify(options), clock.now()],
      );
    });
    const response = await get("/manage/competitions/" + ESPOO, await tokenFor(LEENA));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const draft = (await response.json()) as ManagedCompetition;
    assert.equal(draft.status, "draft");
    assert.equal(draft.id, ESPOO);
    assert.match(draft.version, /^"\d+"$/);
    assert.equal(response.headers.get("etag"), draft.version);
    assert.equal(draft.registrationOpensAt, "2026-12-31T22:00:00.000Z");
    assert.equal(draft.registrationState, "closed");
    assert.deepEqual(draft.setupChecklist, ["street_address", "area", "changes_allowed_until"]);
    assert.deepEqual(draft.refereeNeed, [{ minLicenseLevel: "A", minCount: 2 }]);
    assert.deepEqual(draft.extraFields, [
      {
        key: "tatami",
        label: { fi: "Tatami", en: "Tatami" },
        type: "select",
        required: false,
        options,
        hasValues: false,
      },
    ]);
    assert.deepEqual(draft.video, { layout: "grid", streams: [] });
    assert.equal(draft.categories.length, 12);
    const first = draft.categories[0];
    assert.ok(first);
    assert.equal(first.code, "M");
    assert.deepEqual(first.weightClasses, ["-60", "-66", "-73", "-81", "-90", "-100", "+100"]);
    assert.match(first.version, /^"\d+"$/);
    assert.notEqual(first.version, draft.version);
    assert.ok(draft.categories.every((category) => !category.hasEntries));
  });

  it("includes the original video URLs and checks entries independently of their status", async () => {
    const token = await tokenFor(ADMIN);
    const detail = async (id: string) =>
      (await (await get("/manage/competitions/" + id, token)).json()) as ManagedCompetition;
    const lahti = await detail("0193a5c0-0000-7000-8000-000000000201");
    assert.deepEqual(lahti.video.streams, [
      { tatamiNumber: 1, url: "https://www.youtube.com/live/P2Rsiwl2RYE" },
    ]);
    const vantaa = "0193a5c0-0000-7000-8000-000000000208";
    await transactions.write("test.withdraw", (tx) =>
      tx.query("UPDATE entries SET status = 'withdrawn' WHERE competition_id = $1", [vantaa]),
    );
    const competition = await detail(vantaa);
    assert.deepEqual(
      competition.categories.filter((c) => c.hasEntries).map((c) => c.code),
      ["M", "N"],
    );
  });
});
