// The key of an outside app (features/open-api.md BR-API-019, BR-API-020). It is shown once, when it
// is made, and then exists only with the tester. Never put it in a log, an error or a fixture.
import { createHash, randomBytes } from "node:crypto";

/** Lets secret scanning recognise a key. The scanning rule has the same prefix. */
export const APP_KEY_PREFIX = "judokisa_";

/** 32 characters that can't be mistaken for each other: no I, O, 0 or 1. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Each character holds 5 random bits: 130 in all. */
const LENGTH = 26;
const APP_KEY = new RegExp(`^${APP_KEY_PREFIX}[${ALPHABET}]{${String(LENGTH)}}$`);

/** From the operating system's cryptographic source. 32 divides 256, so every character is as likely. */
export function newAppKey(): string {
  const characters = [...randomBytes(LENGTH)].map((byte) => ALPHABET.charAt(byte % 32));
  return APP_KEY_PREFIX + characters.join("");
}

/** Whether the text could be a key. Anything else needs no look in the database. */
export const looksLikeAppKey = (text: string) => APP_KEY.test(text);

/** What is stored and looked up. The key is random, so a plain SHA-256 can't be guessed back. */
export const appKeyHash = (key: string) => createHash("sha256").update(key).digest("hex");
