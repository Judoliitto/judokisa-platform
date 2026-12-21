import { generateKeyPair, exportJWK, createLocalJWKSet, jwtVerify, SignJWT } from "jose";
import { isUuidV7, uuidv7Generator, type Clock, type TransactionRunner } from "@judokisa/db";
import { problem } from "./problem.ts";

const day = 86400;
export const sessionSeconds = 180 * day;
const accessSeconds = 3600;
const issuer = "urn:judokisa:local";
const audience = "judokisa-web";
const header = { alg: "RS256", kid: "local" };

// The local adapter owns its ephemeral key. A restart invalidates local tokens.
export async function localIdentity(clock: Clock, transactions: TransactionRunner) {
  const { publicKey, privateKey } = await generateKeyPair(header.alg);
  const jwks = { keys: [{ ...(await exportJWK(publicKey)), ...header, use: "sig" }] };
  const verify = accessVerifier(jwks, clock);
  const verifyRefresh = tokenVerifier(jwks, clock, "refresh");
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
    async signIn(accountId: string) {
      const sessionId = nextId();
      const now = clock.now();
      const issued = Math.floor(now.getTime() / 1000);
      return transactions.write("session.create", async (tx) => {
        const {
          rows: [account],
        } = await tx.query<{ local_subject: string }>(
          `
          SELECT local_subject FROM accounts
          WHERE id = $1 AND persona_shortcut AND status = 'active'`,
          [accountId],
        );
        if (!account) throw problem(401, "unauthenticated");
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
    },
  };
}

export type LocalIdentity = Awaited<ReturnType<typeof localIdentity>>;

export function accessVerifier(jwks: Parameters<typeof createLocalJWKSet>[0], clock: Clock) {
  return tokenVerifier(jwks, clock, "access");
}

function tokenVerifier(
  jwks: Parameters<typeof createLocalJWKSet>[0],
  clock: Clock,
  use: "access" | "refresh",
) {
  const keys = createLocalJWKSet(jwks);
  return async (token: string) => {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: [header.alg],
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
