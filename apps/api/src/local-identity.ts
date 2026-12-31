import { createPublicKey, type KeyObject } from "node:crypto";
import { generateKeyPair, exportJWK, createLocalJWKSet, jwtVerify, SignJWT } from "jose";
import {
  isUuidV7,
  uuidv7Generator,
  type Clock,
  type Reader,
  type TransactionRunner,
} from "@judokisa/db";
import { problem } from "./problem.ts";

const day = 86400;
export const sessionSeconds = 180 * day;
const accessSeconds = 3600;
const alg = "RS256";
const audience = "judokisa-web";
const issuerOf = (name: string) => `urn:judokisa:${name}`;

/**
 * The mock of the identity service (developer-experience.md §5.4). Without `shared` it makes a key
 * that only this process has, so a restart invalidates its tokens. On staging every instance of the
 * API gets the same key, and its issuer has another name: neither accepts the other's tokens.
 */
export async function localIdentity(
  clock: Clock,
  transactions: TransactionRunner,
  shared?: { name: string; key: KeyObject },
) {
  const name = shared?.name ?? "local";
  const { publicKey, privateKey } = shared
    ? { publicKey: createPublicKey(shared.key), privateKey: shared.key }
    : await generateKeyPair(alg);
  const header = { alg, kid: name };
  const issuer = issuerOf(name);
  // Only the public half: it is what getLocalKeys answers with.
  const jwks = { keys: [{ ...(await exportJWK(publicKey)), ...header, use: "sig" }] };
  const verify = accessVerifier(jwks, clock, name);
  const verifyRefresh = tokenVerifier(jwks, clock, "refresh", name);
  function sign(
    subject: string,
    sessionId: string,
    use: "access" | "refresh",
    issued: number,
    expires: number,
  ) {
    return new SignJWT({ token_use: use, sid: sessionId, client_id: audience })
      .setProtectedHeader(header)
      .setSubject(subject)
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt(issued)
      .setExpirationTime(expires)
      .sign(privateKey);
  }

  // Records last use and commits an idle revocation before refusing. Only refresh calls this:
  // bearer requests check revocation with a plain read (BR-ID-007, #100).
  async function useSession(subject: string, sessionId: string) {
    const expires = await transactions.write("session.use", async (tx) => {
      const now = clock.now();
      const {
        rows: [session],
      } = await tx.query<{ created_at: Date; last_used_at: Date }>(
        `
        SELECT s.created_at,s.last_used_at FROM sessions s JOIN accounts a ON a.id=s.account_id
        WHERE s.id=$1 AND a.local_subject=$2 AND a.status='active' AND s.revoked_at IS NULL`,
        [sessionId, subject],
      );
      if (!session) return null;
      const end = Math.floor(session.created_at.getTime() / 1000) + sessionSeconds;
      if (
        now.getTime() >= end * 1000 ||
        now.getTime() - session.last_used_at.getTime() >= 30 * day * 1000
      ) {
        await tx.query("UPDATE sessions SET revoked_at=$2 WHERE id=$1", [sessionId, now]);
        return null;
      }
      await tx.query("UPDATE sessions SET last_used_at=$2 WHERE id=$1 AND last_used_at<$2", [
        sessionId,
        now,
      ]);
      return end;
    });
    if (expires === null) throw problem(401, "unauthenticated");
    return expires;
  }
  const nextId = uuidv7Generator(clock);
  async function startSession(accountId: string, persona: boolean) {
    const sessionId = nextId();
    const now = clock.now();
    const issued = Math.floor(now.getTime() / 1000);
    return transactions.write("session.create", async (tx) => {
      const {
        rows: [account],
      } = await tx.query<{ local_subject: string }>(
        // Writing the account also makes a sign-in conflict with shutting the account out at the
        // same moment, so no session is left that a reactivation would bring back.
        `
        UPDATE accounts SET last_sign_in_at = $3
        WHERE id = $1 AND status = 'active' AND (persona_shortcut OR NOT $2)
        RETURNING local_subject`,
        [accountId, persona, now],
      );
      if (!account) return null;
      await tx.query(
        `INSERT INTO sessions (id,account_id,created_at,last_used_at) VALUES ($1,$2,$3,$3)`,
        [sessionId, accountId, now],
      );
      return {
        accessToken: await sign(
          account.local_subject,
          sessionId,
          "access",
          issued,
          issued + accessSeconds,
        ),
        refreshToken: await sign(
          account.local_subject,
          sessionId,
          "refresh",
          issued,
          issued + sessionSeconds,
        ),
      };
    });
  }
  return {
    jwks,
    verify,
    async refresh(cookie: string) {
      const { subject, sessionId } = await verifyRefresh(cookie);
      const end = await useSession(subject, sessionId);
      const issued = Math.floor(clock.now().getTime() / 1000);
      return sign(subject, sessionId, "access", issued, Math.min(end, issued + accessSeconds));
    },
    // An expired or malformed cookie has no session left to end: sign-out still succeeds.
    async signOut(cookie: string) {
      const verified = await verifyRefresh(cookie).catch(() => null);
      if (!verified) return;
      const { sessionId } = verified;
      await transactions.write("session.end", async (tx) => {
        await tx.query("UPDATE sessions SET revoked_at=$2 WHERE id=$1 AND revoked_at IS NULL", [
          sessionId,
          clock.now(),
        ]);
      });
    },
    async signOutEverywhere(accountId: string) {
      await transactions.write("session.end_all", async (tx) => {
        await tx.query(
          "UPDATE sessions SET revoked_at=$2 WHERE account_id=$1 AND revoked_at IS NULL",
          [accountId, clock.now()],
        );
      });
    },
    /** A persona shortcut (developer-experience.md §5.4). */
    async signIn(accountId: string) {
      const tokens = await startSession(accountId, true);
      if (!tokens) throw problem(401, "unauthenticated");
      return tokens;
    },
    /** A newly created account's first session, after `createAccount`. */
    async signInAccount(accountId: string) {
      const tokens = await startSession(accountId, false);
      if (!tokens) throw problem(401, "unauthenticated");
      return tokens;
    },
    /**
     * "Sign in with another email": the mock trusts the address without a code. An address
     * the mock has not seen becomes a new identity-service user; one with an account signs in
     * to it (BR-ID-003). A user without an account gets an access token only, for
     * `createAccount` (BR-ID-010): no session and no refresh cookie until the account exists.
     */
    async signInEmail(email: string): Promise<EmailSignIn> {
      const found = await transactions.write("local_identity.find_or_create", async (tx) => {
        await tx.query(
          "INSERT INTO local_identities (id,email) VALUES ($1,$2) ON CONFLICT (email) DO NOTHING",
          [nextId(), email],
        );
        const {
          rows: [row],
        } = await tx.query<{ subject: string; account_id: string | null; no_birth: boolean }>(
          `
          SELECT i.id AS subject, a.id AS account_id, p.date_of_birth IS NULL AS no_birth
          FROM local_identities i LEFT JOIN accounts a ON a.local_subject=i.id
          LEFT JOIN persons p ON p.id=a.person_id
          WHERE i.email=$1`,
          [email],
        );
        return row;
      });
      if (!found) throw problem(401, "unauthenticated");
      if (found.account_id) {
        // A blacklisted or deactivated account can't sign in (BR-ID-009).
        const tokens = await startSession(found.account_id, false);
        if (!tokens) throw problem(401, "unauthenticated");
        // A migrated Person without a date of birth is asked for it first (BR-ID-023).
        return { state: found.no_birth ? "needs_date_of_birth" : "active", ...tokens };
      }
      const issued = Math.floor(clock.now().getTime() / 1000);
      return {
        state: "needs_profile",
        accessToken: await sign(found.subject, nextId(), "access", issued, issued + accessSeconds),
      };
    },
    /** Deletes an identity-service user that has no account, e.g. after BR-ID-012. */
    async deleteIdentity(subject: string) {
      await transactions.write("local_identity.delete", async (tx) => {
        await tx.query(
          `
          DELETE FROM local_identities WHERE id=$1
          AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.local_subject=$1)`,
          [subject],
        );
      });
    },
  };
}

/** True for an identity-service user that has no account yet (authorization.md §3). */
export async function isNewIdentity(db: Reader, subject: string) {
  const { rows } = await db.query(
    `
    SELECT 1 FROM local_identities i WHERE i.id=$1
    AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.local_subject=i.id)`,
    [subject],
  );
  return rows.length > 0;
}

export type EmailSignIn =
  | { state: "active" | "needs_date_of_birth"; accessToken: string; refreshToken: string }
  | { state: "needs_profile"; accessToken: string };

export type LocalIdentity = Awaited<ReturnType<typeof localIdentity>>;

export function accessVerifier(
  jwks: Parameters<typeof createLocalJWKSet>[0],
  clock: Clock,
  name = "local",
) {
  return tokenVerifier(jwks, clock, "access", name);
}

function tokenVerifier(
  jwks: Parameters<typeof createLocalJWKSet>[0],
  clock: Clock,
  use: "access" | "refresh",
  name: string,
) {
  const keys = createLocalJWKSet(jwks);
  return async (token: string) => {
    const { payload } = await jwtVerify(token, keys, {
      issuer: issuerOf(name),
      audience,
      algorithms: [alg],
      currentDate: clock.now(),
      maxTokenAge: use === "access" ? accessSeconds : sessionSeconds,
      requiredClaims: ["sub", "exp", "sid", "iat"],
    }).catch(() => {
      throw problem(401, "unauthenticated");
    });
    const sid = payload["sid"];
    if (
      payload["token_use"] !== use ||
      !payload.sub ||
      !isUuidV7(payload.sub) ||
      typeof sid !== "string" ||
      !isUuidV7(sid)
    )
      throw problem(401, "unauthenticated");
    return { subject: payload.sub, sessionId: sid };
  };
}
