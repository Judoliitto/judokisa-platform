// The notification service without a database: grouping, texts and the delivery boundary.
// Recipients, retry and rollback are in integration/notifications.test.ts.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, it } from "node:test";
import { testClock } from "@judokisa/db";
import { catalog } from "../src/notifications/catalog.ts";
import type { NotificationDelivery } from "../src/notifications/delivery.ts";
import type { EntryFacts } from "../src/notifications/registration.ts";
import { createNotifications, groupByRecipient } from "../src/notifications/service.ts";

describe("grouping", () => {
  it("AC-NTF-002: one message per recipient with every record once, Finnish unless known", () => {
    const messages = groupByRecipient("competitionCancelled", [
      { recipient: { kind: "account", accountId: "a" }, records: { entryId: ["2"] } },
      { recipient: { kind: "entry_contact", entryId: "a" }, records: { entryId: ["a"] } },
      { recipient: { kind: "account", accountId: "a" }, records: { entryId: ["1", "2"] } },
      { recipient: { kind: "account", accountId: "a" }, records: {}, language: "en" },
    ]);
    assert.deepEqual(messages, [
      {
        notificationId: "competitionCancelled",
        recipient: { kind: "account", accountId: "a" },
        language: "en",
        records: { entryId: ["1", "2"] },
      },
      {
        notificationId: "competitionCancelled",
        recipient: { kind: "entry_contact", entryId: "a" },
        language: "fi",
        records: { entryId: ["a"] },
      },
    ]);
  });
});

describe("texts", () => {
  const facts = {
    competitionName: "Rovaniemen Joulujudo 2026",
    startsOn: "2026-12-05",
    reasonFi: "Kilpailupaikka ei ole käytettävissä.",
    reasonEn: "The venue is not available.",
  };
  const { templates } = catalog.competitionCancelled;

  it("AC-NTF-005: NTF-CMP-001 in Finnish and English", () => {
    assert.deepEqual(templates.fi(facts), {
      subject: "Kilpailu on peruttu: Rovaniemen Joulujudo 2026",
      text: "Kilpailu Rovaniemen Joulujudo 2026 (5.12.2026) on peruttu.\n\nSyy: Kilpailupaikka ei ole käytettävissä.",
    });
    assert.deepEqual(templates.en(facts), {
      subject: "Competition cancelled: Rovaniemen Joulujudo 2026",
      text: "Rovaniemen Joulujudo 2026 (5 December 2026) has been cancelled.\n\nReason: The venue is not available.",
    });
  });

  it("AC-NTF-005: the English text gives the Finnish reason when there is no English one", () => {
    assert.match(
      templates.en({ ...facts, reasonEn: null }).text,
      /Reason: Kilpailupaikka ei ole käytettävissä\.$/,
    );
  });
});

describe("registration texts", () => {
  const entry = {
    names: "Iida Lehtinen",
    category: { fi: "T15 U15 tytöt", en: "T15 U15 girls" },
    weightClass: "-44",
    status: "waitlisted",
  };
  const eetu = {
    names: "Eetu Lehtinen",
    category: { fi: "P11 U11 pojat", en: "P11 U11 boys" },
    weightClass: null,
    status: "registered",
  };
  const facts = (entries: Record<string, EntryFacts[]>) => ({
    competitionName: "Tampereen Talvijudo 2026",
    startsOn: "2026-12-12",
    entries,
  });

  it("AC-NTF-005: NTF-REG-001 lists the batch, with waitlisted entries (NTF-REG-002)", () => {
    const { templates } = catalog.entriesChanged;
    const batch = facts({ createdEntryId: [eetu, entry], withdrawnEntryId: [entry] });
    assert.deepEqual(templates.fi(batch), {
      subject: "Ilmoittautumiset: Tampereen Talvijudo 2026",
      text: "Kilpailu Tampereen Talvijudo 2026 (12.12.2026)\n\nUudet ilmoittautumiset:\n- Eetu Lehtinen, P11 U11 pojat: ilmoitettu\n- Iida Lehtinen, T15 U15 tytöt, −44 kg: jonossa\n\nPerutut ilmoittautumiset:\n- Iida Lehtinen, T15 U15 tytöt, −44 kg",
    });
    assert.deepEqual(templates.en(facts({ changedEntryId: [entry] })), {
      subject: "Registrations: Tampereen Talvijudo 2026",
      text: "Tampereen Talvijudo 2026 (12 December 2026)\n\nChanged registrations:\n- Iida Lehtinen, T15 U15 girls, −44 kg: on the waiting list",
    });
  });

  it("BR-REG-119: NTF-REG-001 gives a moved entry its old and new class", () => {
    const from = { categoryCode: "T13", weightClass: "+52" };
    const { templates } = catalog.entriesChanged;
    const moved = facts({ movedEntryId: [{ ...entry, status: "registered", from }] });
    assert.match(
      templates.fi(moved).text,
      /\n\nSiirretty toiseen luokkaan:\n- Iida Lehtinen, T15 U15 tytöt, −44 kg: ilmoitettu \(aiemmin T13, \+52 kg\)$/,
    );
    assert.match(
      templates.en(moved).text,
      /\n\nMoved to another class:\n- Iida Lehtinen, T15 U15 girls, −44 kg: registered \(previously T13, \+52 kg\)$/,
    );
  });

  it("AC-NTF-005: NTF-REG-003 and NTF-REG-004 in Finnish and English", () => {
    const one = facts({ entryId: [entry] });
    const promoted = catalog.entriesPromoted.templates;
    assert.deepEqual(promoted.fi(one), {
      subject: "Paikka jonotuslistalta: Tampereen Talvijudo 2026",
      text: "Jonotuslistalta on saatu paikka kilpailuun Tampereen Talvijudo 2026 (12.12.2026):\n\n- Iida Lehtinen, T15 U15 tytöt, −44 kg",
    });
    assert.deepEqual(promoted.en(one), {
      subject: "Place from the waiting list: Tampereen Talvijudo 2026",
      text: "Moved from the waiting list into Tampereen Talvijudo 2026 (12 December 2026):\n\n- Iida Lehtinen, T15 U15 girls, −44 kg",
    });
    const late = catalog.entriesWithdrawnLate.templates;
    assert.deepEqual(late.fi(one), {
      subject: "Peruminen ilmoittautumisajan jälkeen: Tampereen Talvijudo 2026",
      text: "Kilpailusta Tampereen Talvijudo 2026 (12.12.2026) on peruttu ilmoittautumisajan päätyttyä:\n\n- Iida Lehtinen, T15 U15 tytöt, −44 kg",
    });
    assert.deepEqual(late.en(one), {
      subject: "Withdrawal after registration closed: Tampereen Talvijudo 2026",
      text: "Withdrawn from Tampereen Talvijudo 2026 (12 December 2026) after registration closed:\n\n- Iida Lehtinen, T15 U15 girls, −44 kg",
    });
  });
});

const src = resolve(import.meta.dirname, "../src");
/** Email and push providers: only a delivery adapter may use one. */
const PROVIDERS = /^(@aws-sdk\/client-(ses|sesv2|sns|pinpoint)|nodemailer|web-push)(\/|$)/;

/** Why `file` (relative to src) may not have this source, or nothing (BR-NTF-002). */
function violations(file: string, source: string): string[] {
  if (file.startsWith("notifications/")) return [];
  // Only the two files that start the API choose the adapter.
  const root = file === "main.ts" || file === "lambda.ts";
  const imports = [...source.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g)];
  return imports.flatMap(([, specifier = ""]) => {
    if (PROVIDERS.test(specifier)) return [specifier];
    if (!specifier.startsWith(".")) return [];
    const target = relative(src, resolve(src, dirname(file), specifier));
    if (target.startsWith("notifications/adapters/")) return root ? [] : [specifier];
    return target === "notifications/delivery.ts" ? [specifier] : [];
  });
}

describe("delivery boundary", () => {
  it("AC-NTF-004: no feature imports a delivery adapter, the port or a provider", () => {
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) =>
      file.endsWith(".ts"),
    );
    assert.ok(files.includes("competitions/status.ts"));
    assert.deepEqual(
      files.flatMap((file) =>
        violations(file, readFileSync(join(src, file), "utf8")).map((found) => `${file}: ${found}`),
      ),
      [],
    );
  });

  it("AC-NTF-004: the check finds each kind of import", () => {
    for (const source of [
      'import { stubDelivery } from "../notifications/adapters/stub.ts";',
      'await import("../notifications/adapters/stub.ts");',
      'import type { NotificationDelivery } from "../notifications/delivery.ts";',
      'export * from "../notifications/delivery.ts";',
      'import nodemailer from "nodemailer";',
      'import { SESv2Client } from "@aws-sdk/client-sesv2";',
    ]) {
      assert.equal(violations("competitions/status.ts", source).length, 1, source);
    }
  });

  it("the service refuses to start without a delivery adapter", () => {
    assert.throws(
      () =>
        createNotifications({
          clock: testClock(new Date("2026-11-22T10:00:00Z")),
          delivery: {} as NotificationDelivery,
        }),
      /delivery\.enqueue/,
    );
  });
});
