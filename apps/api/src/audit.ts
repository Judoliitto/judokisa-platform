import { uuidv7Generator, type Tx } from "@judokisa/db";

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
  const id = uuidv7Generator({ now: () => entry.occurredAt })();
  await tx.query(
    `INSERT INTO audit_entries
       (id, occurred_at, actor_account_id, actor_app_client_id, on_behalf_of_person_id,
        via, action, entity_type, entity_id, before, after, verification_method, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $2, $2)`,
    [
      id,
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
    ],
  );
}
