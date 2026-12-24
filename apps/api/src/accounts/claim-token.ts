// The secret token of a claim invitation's link (ADR-0012 §3). Whoever holds it gets the invited
// person's account, so it exists only in the message and in the body of the request that uses it.
// The database holds its hash. Never put it in a log, an error, an audit entry or an answer.
import { createHash, randomBytes } from "node:crypto";

const DAY_MS = 24 * 60 * 60 * 1000;

/** BR-ID-019: from the creation of the invitation, and again from the sending of its message. */
export const claimLinkExpiry = (from: Date) => new Date(from.getTime() + 14 * DAY_MS);

/** 256 random bits from the operating system's cryptographic source. */
export const newClaimToken = () => randomBytes(32).toString("base64url");

/** What is stored and looked up. The token is random, so a plain SHA-256 can't be guessed back. */
export const claimTokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** The token goes after the #, which browsers send to no server and put in no Referer header. */
export const claimLink = (siteUrl: string, token: string) => `${siteUrl}/kutsu#${token}`;
