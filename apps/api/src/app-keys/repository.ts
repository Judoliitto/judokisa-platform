// Rows of app_clients and app_credentials (features/open-api.md §3). A key comes in here only to be
// hashed, and never goes out.
import type { Tx } from "@judokisa/db";
import type { Database } from "../route.ts";
import { appKeyHash, looksLikeAppKey } from "./key.ts";
import { keyState, type KeyFacts } from "./validity.ts";

/** The pilot's only AppClient. A fixed ID, so making two first keys at once still gives one app. */
const PILOT_APP_ID = "019b5e2f-6c00-7000-8000-000000000001";

export interface AppCredentialRow extends KeyFacts {
  readonly id: string;
  readonly label: string;
  readonly createdAt: Date;
}

/** Whose key it is, or null for an unknown, expired or revoked one. Asked on every request. */
export async function findValidKey(
  db: Database,
  key: string,
  now: Date,
): Promise<{ appId: string; credentialId: string } | null> {
  if (!looksLikeAppKey(key)) return null;
  const { rows } = await db.query<KeyFacts & { appId: string; credentialId: string }>(
    `SELECT c.id AS "credentialId", a.id AS "appId", a.status AS "appStatus",
            c.expires_at AS "expiresAt", c.revoked_at AS "revokedAt"
     FROM app_credentials c JOIN app_clients a ON a.id = c.app_client_id
     WHERE c.secret_hash = $1 AND a.kind = 'public_read'`,
    [appKeyHash(key)],
  );
  const [row] = rows;
  if (!row || keyState(row, now) !== "valid") return null;
  return { appId: row.appId, credentialId: row.credentialId };
}

export async function listAppCredentials(db: Tx): Promise<AppCredentialRow[]> {
  const { rows } = await db.query<AppCredentialRow & Record<string, unknown>>(
    `SELECT c.id, c.label, c.created_at AS "createdAt", c.expires_at AS "expiresAt",
            c.revoked_at AS "revokedAt", a.status AS "appStatus"
     FROM app_credentials c JOIN app_clients a ON a.id = c.app_client_id
     WHERE a.kind = 'public_read'
     ORDER BY c.created_at, c.id`,
  );
  return rows;
}

/**
 * Changes the app's row too, so that of two keys made at once one conflicts and is tried again. It
 * then sees the other's label (#784).
 */
export async function insertPilotCredential(
  tx: Tx,
  credential: { id: string; label: string; secretHash: string; expiresAt: Date },
  now: Date,
): Promise<void> {
  await tx.query(
    `INSERT INTO app_clients (id, name, kind, status, created_at, updated_at)
     VALUES ($1, 'API pilot', 'public_read', 'active', $2, $2)
     ON CONFLICT (id) DO UPDATE SET updated_at = EXCLUDED.updated_at`,
    [PILOT_APP_ID, now],
  );
  await tx.query(
    `INSERT INTO app_credentials
       (id, app_client_id, label, secret_hash, expires_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $6)`,
    [
      credential.id,
      PILOT_APP_ID,
      credential.label,
      credential.secretHash,
      credential.expiresAt,
      now,
    ],
  );
}

/** False when there is no such key. One revoked before keeps its time. */
export async function revokeCredential(tx: Tx, id: string, now: Date): Promise<boolean> {
  const { rowCount } = await tx.query(
    `UPDATE app_credentials SET revoked_at = COALESCE(revoked_at, $2), updated_at = $2
     WHERE id = $1`,
    [id, now],
  );
  return rowCount === 1;
}
