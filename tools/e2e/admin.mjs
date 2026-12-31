// Shared by the browser tests of a person's page in the administration (admin-person.test.mjs and
// admin-roles.test.mjs): signing in as a persona, opening the page and the usual checks.
/* global window, document, fetch, AbortSignal */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { derivedUrls, localEnv, port } from "../dev/lib.mjs";
import { createPool } from "../../packages/db/src/pool.ts";
import { layoutProblems } from "./checks.mjs";
import { choosePersona } from "./sign-in.mjs";

export const origin = `http://localhost:${String(port(localEnv(), "JUDOKISA_WEB_PORT"))}`;
const axePath = createRequire(import.meta.url).resolve("axe-core");
export const phone = { width: 390, height: 844 };
export const web = { width: 1440, height: 900 };
export const id = (number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;

/** A browser, once the stack answers and has bundled the pages that the tests open. */
export async function startBrowser(paths) {
  const deadline = Date.now() + 180_000;
  for (;;) {
    const status = await fetch(origin, { signal: AbortSignal.timeout(30_000) }).then(
      (response) => response.status,
      () => 0,
    );
    if (status === 200) break;
    if (Date.now() > deadline) assert.fail(`${origin} does not answer. Start "pnpm dev".`);
    await sleep(1000);
  }
  const browser = await chromium.launch();
  // The development server bundles dependencies on first use and may then reload the page.
  const page = await browser.newPage();
  for (const path of paths) await page.goto(origin + path, { waitUntil: "networkidle" });
  await page.close();
  return browser;
}

export const openDatabase = () =>
  createPool({ DATABASE_URL: derivedUrls(localEnv()).DATABASE_URL }, 1);

/** How many times an Administrator's opening of the person has been recorded. */
export async function openings(db, personId) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS count FROM audit_entries
     WHERE action = 'person_viewed' AND entity_id = $1`,
    [personId],
  );
  return rows[0].count;
}

/**
 * Removes the recorded openings of the person, also those of an earlier test or run: the stack's
 * clock may stand still, and an opening within an hour of a recorded one adds none (BR-ADM-004).
 */
export const forgetOpenings = (db, personId) =>
  db.query(`DELETE FROM audit_entries WHERE action = 'person_viewed' AND entity_id = $1`, [
    personId,
  ]);

/**
 * A page signed in as the persona. `reads` collects the requests to /users/…, and `api` sends a
 * request of the persona's own past the page.
 */
export async function signedInAs(browser, persona, viewport, run) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(30_000);
  try {
    const page = await context.newPage();
    const reads = [];
    const adminTaskReads = [];
    let authorization;
    let base;
    page.on("request", (request) => {
      const [before, path] = request.url().split("/api/v1/");
      if (path === undefined) return;
      const token = request.headers().authorization;
      if (token) [authorization, base] = [token, `${before}/api/v1/`];
      if (path.startsWith("users/") && request.method() === "GET") reads.push(path);
      if (path === "admin/tasks" && request.method() === "GET") adminTaskReads.push(path);
    });
    await page.goto(origin + "/kirjaudu", { waitUntil: "networkidle" });
    await choosePersona(page, persona);
    await page.waitForURL(origin + "/omat");
    await page.waitForLoadState("networkidle");
    const api = async (path, { method = "GET", body, version, headers } = {}) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          authorization,
          ...(body && { "content-type": "application/json" }),
          ...(version && { "if-match": version }),
          ...headers,
        },
        ...(body && { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: await response.json().catch(() => null) };
    };
    await run(page, { reads, adminTaskReads, api });
  } finally {
    await context.close();
  }
}

export async function openPerson(page, personId, name) {
  await page.goto(`${origin}/yllapito/henkilot/${personId}`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { level: 1, name }).waitFor();
  await history(page).getByText("Uusin ensin.").waitFor();
}

export const section = (page, name) => page.getByRole("region", { name });
export const history = (page) => section(page, "Muutoshistoria");
/** The rows of the change history as shown from 1024 px, each a list of its cells. */
export async function historyTexts(page) {
  const rows = await history(page).getByRole("table").getByRole("row").all();
  return Promise.all(rows.slice(1).map((row) => row.locator("th, td").allInnerTexts()));
}

export async function assertAccessible(page) {
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    // React Aria's announcer holds its message for a moment after the message's text is gone.
    const result = await window.axe.run(
      { include: [document], exclude: [["[data-live-announcer]"]] },
      { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    );
    return result.violations.map(({ id: rule, nodes }) => `${rule}: ${nodes[0]?.target.join(" ")}`);
  });
  assert.deepEqual(violations, []);
}

export async function assertFineAt(page) {
  await assertAccessible(page);
  assert.deepEqual(await layoutProblems(page), []);
}

/** Put the seeded row back after an actual decision or simulated passage of time. */
export async function withRequestRestored(db, request, run) {
  const {
    rows: [before],
  } = await db.query("SELECT * FROM delegations WHERE id = $1", [request]);
  try {
    await run();
  } finally {
    await db.query(
      `UPDATE delegations SET status = $2, requested_at = $3, requested_first_name = $4,
          requested_last_name = $5, verification_method = $6, approved_by_account_id = $7,
          approved_at = $8, valid_until = $9::date, ended_by_account_id = $10, ended_at = $11,
          end_reason = $12, updated_at = $13 WHERE id = $1`,
      [
        request,
        before.status,
        before.requested_at,
        before.requested_first_name,
        before.requested_last_name,
        before.verification_method,
        before.approved_by_account_id,
        before.approved_at,
        before.valid_until,
        before.ended_by_account_id,
        before.ended_at,
        before.end_reason,
        before.updated_at,
      ],
    );
  }
}
