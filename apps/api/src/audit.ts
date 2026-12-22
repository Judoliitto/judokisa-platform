import { uuidv7Generator, type Tx } from "@judokisa/db";
import { insertRows } from "./competitions/creation-repository.ts";

export interface AuditEntry {
  occurredAt: Date;
  actorAccountId: string | null;
  actorAppClientId?: string;
  onBehalfOfPersonId?: string;
  via?: string;
  action: string;
  entityType: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  verificationMethod?: string;
}

/**
 * The audit module only appends (BR-PRV-008). Pass the transaction that changes the
 * record and only the fields it changes. An insert failure must abort that transaction.
 */
export async function appendAudit(tx: Tx, entry: AuditEntry): Promise<void> {
  await appendAudits(tx, [entry]);
}

/** The audit entries of one batch, at least one, all with the same time. */
export async function appendAudits(tx: Tx, entries: readonly AuditEntry[]): Promise<void> {
  const nextId = uuidv7Generator({ now: () => entries[0]?.occurredAt ?? new Date(0) });
  await insertRows(
    tx,
    `INSERT INTO audit_entries
       (id, occurred_at, actor_account_id, actor_app_client_id, on_behalf_of_person_id,
        via, action, entity_type, entity_id, before, after, verification_method, created_at, updated_at)`,
    entries.map((entry) => [
      nextId(),
      entry.occurredAt,
      entry.actorAccountId,
      entry.actorAppClientId ?? null,
      entry.onBehalfOfPersonId ?? null,
      entry.via ?? null,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.before === null ? null : JSON.stringify(entry.before),
      entry.after === null ? null : JSON.stringify(entry.after),
      entry.verificationMethod ?? null,
      entry.occurredAt,
      entry.occurredAt,
    ]),
  );
}
