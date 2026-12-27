// `pnpm app-key` makes, lists and revokes the keys of the API pilot's testers (features/open-api.md
// BR-API-023, BR-API-028). bin/app-key.ts is the start file. It works on the database of DATABASE_URL,
// so a key works only in that environment. Only `make` prints a key, once.
import {
  clockFromEnv,
  createPool,
  createTransactionRunner,
  uuidv7Generator,
  type Clock,
  type Env,
  type Pool,
} from "@judokisa/db";
import { finnishDate } from "../competitions/calendar.ts";
import { appKeyHash, newAppKey } from "./key.ts";
import { insertPilotCredential, listAppCredentials, revokeCredential } from "./repository.ts";
import {
  expiryAfter,
  isAllowedLastDay,
  isCalendarDate,
  keyState,
  lastDayOf,
  MAX_KEY_DAYS,
} from "./validity.ts";

const USAGE = [
  "✗ Usage:",
  "  pnpm app-key make <label> <last day>   e.g. pnpm app-key make tester-1 2027-01-31",
  "  pnpm app-key list",
  "  pnpm app-key revoke <key ID>",
];
/** Only a number, so that a label can't be a person's name. */
const LABEL = /^tester-[1-9]\d{0,3}$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export interface AppKeyCliOptions {
  readonly args: readonly string[];
  readonly env: Env;
  readonly print: (line: string) => void;
}

/** The exit code: 0 when it was done, 1 when it failed, 2 when nothing was run. */
export async function runAppKeyCli({ args, env, print }: AppKeyCliOptions): Promise<0 | 1 | 2> {
  if ((env["CI"] ?? "") !== "") {
    print("✗ pnpm app-key isn't run in CI: a new key would be in its log");
    return 2;
  }
  const command = parse(args);
  if (!command) {
    USAGE.forEach(print);
    return 2;
  }

  let db: Pool | undefined;
  try {
    const clock = clockFromEnv(env);
    db = createPool(env, 2);
    return await command({ db, clock, print });
  } catch (error) {
    // The message could quote a value, so only the kind of error and its code are told.
    const kind = error instanceof Error ? error.name : "Error";
    const code =
      typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    print(`✗ The command failed: ${[kind, code].filter(Boolean).join(" ")}`);
    print("  Check DATABASE_URL and that the database is migrated");
    return 1;
  } finally {
    await db?.end();
  }
}

interface Context {
  readonly db: Pool;
  readonly clock: Clock;
  readonly print: (line: string) => void;
}
type Command = (context: Context) => Promise<0 | 1>;

function parse([name, first, second, ...others]: readonly string[]): Command | null {
  if (others.length > 0) return null;
  if (name === "make" && first !== undefined && second !== undefined) {
    return (context) => makeKey(context, first, second);
  }
  if (name === "list" && first === undefined) return listKeys;
  if (name === "revoke" && first !== undefined && second === undefined) {
    return (context) => revokeKey(context, first);
  }
  return null;
}

async function makeKey(
  { db, clock, print }: Context,
  label: string,
  lastDay: string,
): Promise<0 | 1> {
  const now = clock.now();
  if (!LABEL.test(label)) {
    print("✗ The label must be like tester-1, never a person's name");
    return 1;
  }
  if (!isCalendarDate(lastDay) || !isAllowedLastDay(lastDay, now)) {
    print(
      `✗ The last day must be a date like 2027-01-31, from today to ${String(MAX_KEY_DAYS)} days from now`,
    );
    return 1;
  }
  const key = newAppKey();
  const credential = {
    id: uuidv7Generator(clock)(),
    label,
    secretHash: appKeyHash(key),
    expiresAt: expiryAfter(lastDay),
  };
  const made = await createTransactionRunner(db).write("app_key.make", async (tx) => {
    const keys = await listAppCredentials(tx);
    // Labels tell keys apart, so two keys that work never share one.
    if (keys.some((other) => other.label === label && keyState(other, now) === "valid")) {
      return false;
    }
    await insertPilotCredential(tx, credential, now);
    return true;
  });
  if (!made) {
    print(`✗ ${label} has a valid key already. Revoke it first, or use another label`);
    return 1;
  }
  print(`✓ Made a key for ${label}. It works until the end of ${lastDay}, Finnish time`);
  print(`  ID:  ${credential.id}`);
  print(`  Key: ${key}`);
  print("  The key isn't shown again. Send it privately to one tester");
  return 0;
}

async function listKeys({ db, clock, print }: Context): Promise<0 | 1> {
  const keys = await listAppCredentials(db);
  if (keys.length === 0) print("  No keys");
  for (const key of keys) {
    const revoked = key.revokedAt ? `, revoked ${finnishDate(key.revokedAt)}` : "";
    print(
      `  ${key.id}  ${key.label}  ${keyState(key, clock.now())}  ` +
        `made ${finnishDate(key.createdAt)}, last day ${lastDayOf(key.expiresAt)}${revoked}`,
    );
  }
  return 0;
}

async function revokeKey({ db, clock, print }: Context, id: string): Promise<0 | 1> {
  const revoked =
    UUID.test(id) &&
    (await createTransactionRunner(db).write("app_key.revoke", (tx) =>
      revokeCredential(tx, id, clock.now()),
    ));
  // Never repeats what was given: someone may paste the key instead of its ID.
  print(revoked ? "✓ Revoked" : "✗ There is no key with this ID. See `pnpm app-key list`");
  return revoked ? 0 : 1;
}
