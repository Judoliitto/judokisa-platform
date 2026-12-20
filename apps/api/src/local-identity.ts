import { generateKeyPair, exportJWK, createLocalJWKSet, jwtVerify, SignJWT } from "jose";
import { isUuidV7, uuidv7Generator, type Clock, type TransactionRunner } from "@judokisa/db";
import { problem } from "./problem.ts";

const issuer = "urn:judokisa:local";
const audience = "judokisa-web";
const header = { alg: "RS256", kid: "local" };

// The local adapter owns its ephemeral key. A restart invalidates local tokens.
export async function localIdentity(clock: Clock, transactions: TransactionRunner) {
  const { publicKey, privateKey } = await generateKeyPair(header.alg);
  const jwks = { keys: [{ ...(await exportJWK(publicKey)), ...header, use: "sig" }] };
  const verify = accessVerifier(jwks, clock);
  const nextId = uuidv7Generator(clock);
  return {
    jwks,
    verify,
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
        const sign = (use: string, lifetime: number) =>
          new SignJWT({ token_use: use, sid: sessionId, client_id: audience })
            .setProtectedHeader(header)
            .setSubject(account.local_subject)
            .setIssuer(issuer)
            .setAudience(audience)
            .setIssuedAt(issued)
            .setExpirationTime(issued + lifetime)
            .sign(privateKey);
        return {
          accessToken: await sign("access", 3600),
          refreshToken: await sign("refresh", 180 * 86400),
        };
      });
    },
  };
}

export type LocalIdentity = Awaited<ReturnType<typeof localIdentity>>;

export function accessVerifier(jwks: Parameters<typeof createLocalJWKSet>[0], clock: Clock) {
  const keys = createLocalJWKSet(jwks);
  return async (token: string) => {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: [header.alg],
      currentDate: clock.now(),
      maxTokenAge: 3600,
      requiredClaims: ["sub", "exp", "sid", "iat"],
    }).catch(() => {
      throw problem(401, "unauthenticated");
    });
    const sid = payload["sid"];
    if (
      payload["token_use"] !== "access" ||
      !payload.sub ||
      !isUuidV7(payload.sub) ||
      typeof sid !== "string" ||
      !isUuidV7(sid)
    )
      throw problem(401, "unauthenticated");
    return { subject: payload.sub, sessionId: sid };
  };
}
