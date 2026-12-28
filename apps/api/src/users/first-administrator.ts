// `pnpm first-administrator` makes the first Administrator of an environment (features/admin.md
// BR-ADM-012, BR-ADM-010). bin/first-administrator.ts is the start file. It works on the database of
// DATABASE_URL. The sign-in email is personal data: it is asked for, so that it isn't in the shell
// history, and it is never printed or logged (hard rule 2).
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import {
  clockFromEnv,
  createPool,
  createTransactionRunner,
  uuidv7Generator,
  type Clock,
  type Env,
  type Pool,
  type TransactionRunner,
} from "@judokisa/db";
import { appendAudit } from "../audit.ts";
import { holdAdministration } from "./administer-account.ts";

export type FirstAdministratorResult =
  | { readonly outcome: "made"; readonly accountId: string }
  | { readonly outcome: "administrator_exists" | "no_active_account" };

/**
 * Gives the role to the active account that signs in with this email, unless there is an active
 * Administrator already. The sign-in email is read from the local identity service; the lookup in
 * Cognito comes with its sign-in (Q200).
 */
export function makeFirstAdministrator(
  { transactions, clock }: { transactions: TransactionRunner; clock: Clock },
  email: string,
): Promise<FirstAdministratorResult> {
  const id = uuidv7Generator(clock)();
  return transactions.write(
    "federation_role.first_administrator",
    async (tx): Promise<FirstAdministratorResult> => {
      const now = clock.now();
      // Of two runs at once, the second one conflicts here and then finds the first one's role.
      await holdAdministration(tx, now);
      const administrators = await tx.query(
        `SELECT 1 FROM federation_roles f JOIN accounts a ON a.id = f.account_id
          WHERE f.role = 'administrator' AND a.status = 'active' LIMIT 1`,
      );
      if (administrators.rows.length > 0) return { outcome: "administrator_exists" };
      // Sign-in saves addresses trimmed and in lower case.
      const {
        rows: [account],
      } = await tx.query<{ id: string }>(
        `SELECT a.id FROM accounts a JOIN local_identities i ON i.id = a.local_subject
          WHERE i.email = $1 AND a.status = 'active'`,
        [email.trim().toLowerCase()],
      );
      if (!account) return { outcome: "no_active_account" };
      // granted_by_account_id stays empty: nobody signed in gave the role.
      await tx.query(
        `INSERT INTO federation_roles (id, account_id, role, created_at)
         VALUES ($1, $2, 'administrator', $3)`,
        [id, account.id, now],
      );
      await appendAudit(tx, {
        occurredAt: now,
        actorAccountId: null,
        via: "command:first-administrator",
        action: "federation_role_granted",
        entityType: "account",
        entityId: account.id,
        before: null,
        after: { role: "administrator" },
      });
      return { outcome: "made", accountId: account.id };
    },
  );
}

/**
 * Writes the question and reads one line without showing it, so that the answer stays off the
 * screen and out of the terminal's scrollback. Empty when the input ends or Ctrl+C is pressed.
 */
export function askHidden(
  question: string,
  input: NodeJS.ReadableStream & { readonly isTTY?: boolean },
  output: NodeJS.WritableStream,
): Promise<string> {
  // At a terminal, readline does the echoing itself, and here it echoes into nothing.
  const silent = new Writable({
    write: (_chunk, _encoding, done) => {
      done();
    },
  });
  const lines = createInterface({
    input,
    output: silent,
    terminal: input.isTTY === true,
    historySize: 0,
  });
  // Only now is the terminal's own echo off, so nothing typed or pasted early is shown.
  output.write(question);
  return new Promise((resolve) => {
    let answer = "";
    lines.once("line", (line) => {
      answer = line;
      lines.close();
    });
    lines.once("SIGINT", () => {
      lines.close();
    });
    lines.once("close", () => {
      output.write("\n");
      resolve(answer);
    });
  });
}

export interface FirstAdministratorCliOptions {
  readonly args: readonly string[];
  readonly env: Env;
  /** Asks for one line without showing it. */
  readonly ask: (question: string) => Promise<string>;
  readonly print: (line: string) => void;
}

/** The exit code: 0 when it was done, 1 when it was refused or failed, 2 when nothing was run. */
export async function runFirstAdministratorCli({
  args,
  env,
  ask,
  print,
}: FirstAdministratorCliOptions): Promise<0 | 1 | 2> {
  if (args.length > 0) {
    // Never repeats what was given: it may be the email.
    print("✗ Usage: pnpm first-administrator");
    print("  It asks for the email. Don't give it on the command line: the shell saves that");
    return 2;
  }

  let db: Pool | undefined;
  try {
    const clock = clockFromEnv(env);
    db = createPool(env, 2);
    const email = await ask("Sign-in email of the account (not shown as you type): ");
    if (email.trim() === "") {
      print("✗ No email was given. Nothing was changed");
      return 2;
    }
    const result = await makeFirstAdministrator(
      { clock, transactions: createTransactionRunner(db) },
      email,
    );
    if (result.outcome === "made") {
      print(`✓ Made the first Administrator. Account ID: ${result.accountId}`);
      return 0;
    }
    if (result.outcome === "administrator_exists") {
      print("✗ There is an active Administrator already. Nothing was changed");
      print("  Administrators give the role to others on the site");
    } else {
      print("✗ No active account signs in with that email. Nothing was changed");
      print("  Sign in once to make the account, then check the address and run this again");
    }
    return 1;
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
