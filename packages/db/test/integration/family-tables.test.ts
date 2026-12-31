// The rules the family tables back themselves (migrations 0040-0043): what must hold even when
// two requests race or a query forgets a check.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { testClock } from "../../src/clock.ts";
import { migrate } from "../../src/migrate.ts";
import { createTransactionRunner } from "../../src/transaction.ts";
import { uuidv7Generator } from "../../src/uuid.ts";
import { throwAwayDatabase } from "./helpers.ts";

const db = throwAwayDatabase();
const clock = testClock(new Date("2026-11-22T10:00:00Z"));
const nextId = uuidv7Generator(clock);
const now = clock.now();

type Row = Record<string, unknown>;

async function insert(table: string, row: Row): Promise<string> {
  const values: Row = { id: nextId(), created_at: now, updated_at: now, ...row };
  const columns = Object.keys(values);
  await db.pool().query(
    `INSERT INTO ${table} (${columns.join(", ")})
     VALUES (${columns.map((_, index) => `$${String(index + 1)}`).join(", ")})`,
    Object.values(values),
  );
  return values["id"] as string;
}

/** The write is refused by exactly this constraint. */
const refused = (write: Promise<unknown>, constraint: string) =>
  assert.rejects(write, (error: { constraint?: string }) => {
    assert.equal(error.constraint, constraint);
    return true;
  });

describe("the family tables", () => {
  before(async () => {
    await migrate(
      createTransactionRunner(db.pool()),
      clock,
      join(import.meta.dirname, "..", "..", "migrations"),
    );
  });

  describe("delegations", () => {
    const delegation = (row: Row = {}) => ({
      subject_person_id: nextId(),
      delegate_person_id: nextId(),
      type: "guardian",
      status: "requested",
      requested_by_account_id: nextId(),
      requested_at: now,
      ...row,
    });
    const ended = { status: "rejected", ended_at: now, end_reason: "rejected" };

    it("has one open row per delegate, subject and type, and any number of ended ones", async () => {
      const link = delegation();
      await insert("delegations", { ...link, ...ended });
      await insert("delegations", { ...link, ...ended });
      const id = await insert("delegations", link);
      await refused(insert("delegations", link), "delegations_one_open");
      await refused(
        insert("delegations", { ...link, status: "active", verification_method: "administrator" }),
        "delegations_one_open",
      );
      await insert("delegations", { ...link, type: "coach" });
      await insert("delegations", { ...link, delegate_person_id: nextId() });
      await db
        .pool()
        .query(
          "UPDATE delegations SET status='rejected', ended_at=$2, end_reason='request_expired' WHERE id=$1",
          [id, now],
        );
      await insert("delegations", link);
    });

    it("refuses one's own delegate, an unverified active link and an end without a reason", async () => {
      const person = nextId();
      await refused(
        insert(
          "delegations",
          delegation({ subject_person_id: person, delegate_person_id: person }),
        ),
        "delegations_not_self",
      );
      await refused(
        insert("delegations", delegation({ status: "active" })),
        "delegations_active_verified",
      );
      await refused(
        insert("delegations", delegation({ status: "rejected", ended_at: now })),
        "delegations_ended",
      );
      await refused(
        insert("delegations", delegation({ end_reason: "rejected" })),
        "delegations_ended",
      );
    });

    it("holds the typed name only in a request that is pending or was not approved", async () => {
      const typed = { requested_first_name: "Aino", requested_last_name: "Koskinen" };
      await insert("delegations", delegation(typed));
      await insert("delegations", delegation({ ...typed, ...ended }));
      await refused(
        insert(
          "delegations",
          delegation({ ...typed, status: "active", verification_method: "athlete_approval" }),
        ),
        "delegations_requested_name",
      );
    });
  });

  describe("action tokens and claim invitations", () => {
    const token = (row: Row = {}) => ({
      purpose: "claim_invitation",
      subject_id: nextId(),
      expires_at: now,
      ...row,
    });
    const invitation = (row: Row = {}) => ({
      person_id: nextId(),
      kind: "guardian_invite",
      email: "eetu.lehtinen@example.com",
      invited_by_account_id: nextId(),
      token_id: nextId(),
      status: "pending",
      ...row,
    });

    it("allows many tokens without a hash, and each hash once", async () => {
      await insert("action_tokens", token());
      await insert("action_tokens", token());
      const token_hash = "0".repeat(64);
      await insert("action_tokens", token({ token_hash }));
      await refused(insert("action_tokens", token({ token_hash })), "action_tokens_hash");
      await refused(
        insert("action_tokens", token({ token_hash: "not-a-hash" })),
        "action_tokens_hash_length",
      );
    });

    it("has one pending invitation per person, and no email once it has ended", async () => {
      const pending = invitation();
      const id = await insert("claim_invitations", pending);
      const second = { ...pending, token_id: nextId() };
      await refused(insert("claim_invitations", second), "claim_invitations_one_pending");
      await refused(
        db.pool().query("UPDATE claim_invitations SET status='revoked' WHERE id=$1", [id]),
        "claim_invitations_email",
      );
      await db
        .pool()
        .query("UPDATE claim_invitations SET status='revoked', email=NULL WHERE id=$1", [id]);
      await insert("claim_invitations", second);
    });

    it("names the inviter, except at 18, and the account that accepted", async () => {
      const nobody = { invited_by_account_id: null };
      await refused(insert("claim_invitations", invitation(nobody)), "claim_invitations_inviter");
      await insert("claim_invitations", invitation({ ...nobody, kind: "turned_18" }));
      await refused(
        insert("claim_invitations", invitation({ status: "accepted", email: null })),
        "claim_invitations_accepted",
      );
    });
  });

  describe("outbound messages", () => {
    it("has one message per event and recipient, due only while it waits", async () => {
      const message = {
        event_id: nextId(),
        notification_id: "invitedToClaim",
        event: "{}",
        site_url: "http://localhost:3000",
        records: "{}",
        language: "fi",
        channel: "email",
        recipient_kind: "invitation",
        recipient_id: nextId(),
        recipient_email: "eetu.lehtinen@example.com",
        status: "queued",
        next_attempt_at: now,
      };
      const id = await insert("outbound_messages", message);
      await refused(insert("outbound_messages", message), "outbound_messages_one_per_recipient");
      await refused(
        db.pool().query("UPDATE outbound_messages SET status='sent' WHERE id=$1", [id]),
        "outbound_messages_waiting",
      );
      await db
        .pool()
        .query(
          "UPDATE outbound_messages SET status='sent', next_attempt_at=NULL, finished_at=$2 WHERE id=$1",
          [id, now],
        );
    });
  });
});
