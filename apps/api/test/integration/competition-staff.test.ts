// Competition staff (features/competition-staff-video.md BR-CMP-024, BR-CMP-025): AC-CMP-017, the staff
// search, and the Maintainer's denial on these personal data reads (AC-AUTH-015).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { deferredCompetitionIntegrations } from "../../src/competitions/deferred-integrations.ts";
import type { StaffCandidate } from "../../src/competitions/staff-repository.ts";
import type { StaffMember } from "../../src/competitions/staff-types.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { credentialResolver } from "../../src/principal.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const ESPOO = "0193a5c0-0000-7000-8000-000000000205";
const VANTAA = "0193a5c0-0000-7000-8000-000000000208";
const LEENA = "0193a5c0-0000-7000-8000-000000004106";
const HEIDI = "0193a5c0-0000-7000-8000-000000004110";
const MIKKO = "0193a5c0-0000-7000-8000-000000004103";
const KAISA = "0193a5c0-0000-7000-8000-000000004108";
const VILLE = "0193a5c0-0000-7000-8000-000000004111";
let identity: LocalIdentity;
let transactions: TransactionRunner;
const logLines: string[] = [];

function app() {
  return createApp({
    routes,
    services: { ...deferredCompetitionIntegrations, clock, identity, db: db.pool(), transactions },
    logSink: (line) => logLines.push(line),
  });
}

async function as(accountId: string) {
  const { accessToken } = await identity.signIn(accountId);
  const authorization = "Bearer " + accessToken;
  const api = app();
  const json = { authorization, "content-type": "application/json" };
  return {
    accessToken,
    list: (competitionId = ESPOO) =>
      api.request(`/api/v1/competitions/${competitionId}/staff`, { headers: { authorization } }),
    add: (accountId: string, role: string, competitionId = ESPOO, key: string = randomUUID()) =>
      api.request(`/api/v1/competitions/${competitionId}/staff`, {
        method: "POST",
        headers: { ...json, "idempotency-key": key },
        body: JSON.stringify({ accountId, role }),
      }),
    search: (q: unknown, competitionId = ESPOO) =>
      api.request(`/api/v1/competitions/${competitionId}/staff-candidates/search`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ q }),
      }),
    remove: (staffId: string) =>
      api.request(`/api/v1/competition-staff/${staffId}/remove`, {
        method: "POST",
        headers: { authorization },
      }),
    primary: (staffId: string) =>
      api.request(`/api/v1/competition-staff/${staffId}/primary-contact`, {
        method: "POST",
        headers: { authorization },
      }),
    async edit(section: "settings" | "video") {
      const read = await api.request(`/api/v1/manage/competitions/${ESPOO}`, {
        headers: { authorization },
      });
      if (read.status !== 200) return read.status;
      const etag = read.headers.get("etag") ?? "";
      const response = await api.request(`/api/v1/competitions/${ESPOO}/${section}`, {
        method: section === "video" ? "PUT" : "PATCH",
        headers: { ...json, "if-match": etag },
        body: JSON.stringify(
          section === "video"
            ? { layout: "grid", streams: [] }
            : { entryFee: { fi: "35 € kilpailijalta", en: null } },
        ),
      });
      return response.status;
    },
  };
}

async function staff(competitionId = ESPOO) {
  const response = await (await as(KAISA)).list(competitionId);
  assert.equal(response.status, 200);
  return ((await response.json()) as { items: StaffMember[] }).items;
}

async function principalOf(accountId: string) {
  const { accessToken } = await identity.signIn(accountId);
  const principal = await credentialResolver({ clock, db: db.pool(), identity })(
    new Request("http://localhost/api/v1/me", {
      headers: { authorization: "Bearer " + accessToken },
    }),
  );
  assert.ok(principal.kind === "account");
  return principal;
}

async function created(response: Response) {
  assert.equal(response.status, 201);
  return (await response.json()) as StaffMember;
}

describe("competition staff", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    // AC-CMP-017 starts with Leena not yet on the staff list (test database only).
    await db.pool().query("DELETE FROM competition_staff WHERE account_id = $1", [LEENA]);
  });

  it("AC-CMP-017: staff assignment", async () => {
    const kaisa = await as(KAISA);
    const leenaManager = await created(await kaisa.add(LEENA, "competition_manager"));
    const leenaVideo = await created(await kaisa.add(LEENA, "video_operator"));
    assert.deepEqual(
      { name: leenaManager.name, role: leenaManager.role, primary: leenaManager.isPrimaryContact },
      { name: "Leena Virtanen", role: "competition_manager", primary: false },
    );
    const marked = await kaisa.primary(leenaManager.id);
    assert.equal(marked.status, 200);
    const afterMark = (await marked.json()) as { items: StaffMember[] };
    assert.deepEqual(
      afterMark.items.filter((row) => row.isPrimaryContact).map((row) => row.id),
      [leenaManager.id],
    );

    // At her next request she can edit its settings and its video.
    const leena = await as(LEENA);
    assert.equal(await leena.edit("settings"), 200);
    assert.equal(await leena.edit("video"), 200);

    const operator = await created(await leena.add(MIKKO, "judoshiai_operator"));
    assert.ok((await staff()).some((row) => row.id === operator.id));

    assert.equal((await leena.add(HEIDI, "competition_manager")).status, 403);
    // Nor may she set the primary contact or remove a manager role, her own included.
    assert.equal((await leena.primary(leenaManager.id)).status, 403);
    assert.equal((await leena.remove(leenaManager.id)).status, 403);

    assert.equal((await kaisa.remove(leenaManager.id)).status, 204);
    const after = await staff();
    assert.equal(after.filter((row) => row.isPrimaryContact).length, 0);
    assert.deepEqual(
      after.filter((row) => row.accountId === LEENA).map((row) => [row.id, row.role]),
      [[leenaVideo.id, "video_operator"]],
    );
    // The removal ends the manager role at her next request; the video role stays.
    const leenaNow = await as(LEENA);
    assert.equal(await leenaNow.edit("settings"), 403);
    assert.equal(await leenaNow.edit("video"), 200);
    assert.equal((await leenaNow.add(MIKKO, "video_operator")).status, 403);

    // A visitor never sees who is on the staff, of a draft or of a published competition.
    await created(await kaisa.add(LEENA, "video_operator", VANTAA));
    const visitor = app();
    for (const [key, status] of [
      [ESPOO, 404],
      [VANTAA, 200],
      ["vantaan-kesajudo-2027", 200],
    ] as const) {
      const response = await visitor.request(`/api/v1/competitions/${key}`);
      assert.equal(response.status, status, key);
      const body = await response.text();
      for (const value of ["Leena", "Virtanen", "Mikko", LEENA, "staff", "primaryContact"]) {
        assert.ok(!body.includes(value), `${key} names no staff (${value})`);
      }
    }
    assert.equal((await visitor.request(`/api/v1/competitions/${ESPOO}/staff`)).status, 401);

    const { rows: audits } = await db.pool().query<{ action: string; entity_id: string }>(
      `SELECT action, entity_id FROM audit_entries
        WHERE action LIKE 'competition_staff%' OR action = 'competition_primary_contact_set'
        ORDER BY action`,
    );
    // The test clock stands still, so the entries are compared as a set.
    assert.deepEqual(
      audits.map((row) => row.action),
      [
        "competition_primary_contact_set",
        "competition_staff_added",
        "competition_staff_added",
        "competition_staff_added",
        "competition_staff_added",
        "competition_staff_removed",
      ],
    );
  });

  it("AC-CMP-017: one role once, removed roles reopen, one primary contact", async () => {
    const kaisa = await as(KAISA);
    // Giving a removed role again reopens its row.
    const leenaManager = await created(await kaisa.add(LEENA, "competition_manager"));
    const leena = await as(LEENA);
    const rows = await staff();
    const mikko = rows.find((row) => row.accountId === MIKKO);
    assert.ok(mikko);
    const duplicate = await leena.add(MIKKO, "judoshiai_operator");
    assert.equal(duplicate.status, 409);
    assert.equal(((await duplicate.json()) as { code: string }).code, "staff_role_exists");

    assert.equal((await leena.remove(mikko.id)).status, 204);
    const again = await leena.remove(mikko.id);
    assert.equal(again.status, 409);
    assert.equal(((await again.json()) as { code: string }).code, "staff_already_removed");
    assert.equal(
      (await principalOf(MIKKO)).competitionRoles.filter((row) => row.competitionId === ESPOO)
        .length,
      0,
    );
    const reopened = await created(await leena.add(MIKKO, "judoshiai_operator"));
    assert.equal(reopened.id, mikko.id);

    // Only a current Competition Manager row can be the primary contact, and only one is.
    const notManager = await kaisa.primary(mikko.id);
    assert.equal(notManager.status, 422);
    assert.equal(((await notManager.json()) as { code: string }).code, "not_a_competition_manager");
    const heidiAsManager = await created(await kaisa.add(HEIDI, "competition_manager"));
    assert.equal((await kaisa.primary(leenaManager.id)).status, 200);
    assert.equal((await kaisa.primary(heidiAsManager.id)).status, 200);
    assert.deepEqual(
      (await staff()).filter((row) => row.isPrimaryContact).map((row) => row.id),
      [heidiAsManager.id],
    );

    assert.equal((await kaisa.add(randomUUID(), "video_operator")).status, 422);
    assert.equal((await kaisa.add(MIKKO, "referee")).status, 422);
    assert.equal((await kaisa.primary("0193a5c0-0000-7000-8000-000000009999")).status, 404);
  });

  it("AC-CMP-017: a repeated add with the same Idempotency-Key returns the first answer", async () => {
    const kaisa = await as(KAISA);
    const key = randomUUID();
    const first = await created(await kaisa.add(MIKKO, "video_operator", ESPOO, key));
    const replay = await created(await kaisa.add(MIKKO, "video_operator", ESPOO, key));
    assert.deepEqual(replay, first);
    assert.equal((await kaisa.add(MIKKO, "competition_responsible", ESPOO, key)).status, 409);
    assert.equal(
      (await staff()).filter((row) => row.accountId === MIKKO && row.role === "video_operator")
        .length,
      1,
    );
  });

  it("AC-CMP-017: staff search finds by exact email or name and shows no contact details", async () => {
    const kaisa = await as(KAISA);
    logLines.length = 0;
    const byEmail = await kaisa.search("Leena.Virtanen@example.com");
    assert.equal(byEmail.status, 200);
    const emailBody = await byEmail.text();
    const items = (JSON.parse(emailBody) as { items: StaffCandidate[] }).items;
    assert.deepEqual(items, [
      { accountId: LEENA, name: "Leena Virtanen", clubName: "Espoon JK", birthYear: 1981 },
    ]);
    assert.ok(!emailBody.includes("@"));
    assert.ok(!emailBody.includes("1981-01-27"));

    const partial = await kaisa.search("leena.virtanen@example");
    assert.deepEqual(((await partial.json()) as { items: unknown[] }).items, []);
    const byName = (await (await kaisa.search("virtanen LEENA")).json()) as {
      items: StaffCandidate[];
    };
    assert.deepEqual(
      byName.items.map((item) => item.accountId),
      [LEENA],
    );
    const folded = (await (await kaisa.search("mäkelä")).json()) as { items: StaffCandidate[] };
    assert.deepEqual(
      folded.items.map((item) => item.name),
      ["Jari Mäkelä"],
    );
    assert.equal((await kaisa.search("L")).status, 422);
    assert.equal((await kaisa.search(42)).status, 422);

    // The search text is never logged.
    for (const value of ["Leena", "leena", "virtanen", "example", "mäkelä", "makela"]) {
      assert.ok(!logLines.some((line) => line.toLowerCase().includes(value.toLowerCase())), value);
    }
    // A Competition Manager may search to add staff in their own competition; other staff not.
    await created(await kaisa.add(LEENA, "competition_manager", VANTAA));
    assert.equal((await (await as(LEENA)).search("Mikko", VANTAA)).status, 200);
    assert.equal((await (await as(MIKKO)).search("Leena")).status, 403);
  });

  it("AC-AUTH-015: the Maintainer reads no staff list or staff search", async () => {
    const ville = await as(VILLE);
    for (const response of [await ville.list(), await ville.search("Leena Virtanen")]) {
      assert.ok([403, 404].includes(response.status), String(response.status));
      const body = await response.text();
      for (const value of ["Leena", "Virtanen", "Heidi", "@"]) assert.ok(!body.includes(value));
    }
  });
});
