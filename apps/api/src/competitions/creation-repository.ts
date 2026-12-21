import type { Tx } from "@judokisa/db";
import type { NewCompetition } from "./creation.ts";
import { availableSlug, slugBase } from "./slug.ts";

// Requirements §3, in display order. Q4 keeps the different M21 and N21 minima.
const categories = [
  ["M", "Miehet", "Men", 18, null, "men", "-60 -66 -73 -81 -90 -100 +100"],
  ["M21", "U21 miehet", "U21 men", 18, 21, "men", "-55 -60 -66 -73 -81 -90 +90"],
  ["P18", "U18 pojat", "U18 boys", 15, 18, "men", "-45 -50 -60 -66 -73 -81 +81"],
  ["P15", "U15 pojat", "U15 boys", 13, 15, "men", "-34 -38 -42 -46 -50 -55 -60 -66 +66"],
  ["P13", "U13 pojat", "U13 boys", 11, 13, "men", "-30 -34 -38 -42 -46 -50 -55 +55"],
  ["P11", "U11 pojat", "U11 boys", 9, 11, "men", "-27 -30 -34 -38 -42 -46 -50 -55 +55"],
  ["N", "Naiset", "Women", 18, null, "women", "-48 -52 -57 -63 -70 -78 +78"],
  ["N21", "U21 naiset", "U21 women", 15, 21, "women", "-48 -52 -57 -63 -70 +70"],
  ["T18", "U18 tytöt", "U18 girls", 15, 18, "women", "-44 -48 -52 -57 -63 +63"],
  ["T15", "U15 tytöt", "U15 girls", 13, 15, "women", "-32 -36 -40 -44 -48 -52 -57 -63 +63"],
  ["T13", "U13 tytöt", "U13 girls", 11, 13, "women", "-28 -32 -36 -40 -44 -48 -52 +52"],
  ["T11", "U11 tytöt", "U11 girls", 9, 11, "women", "-25 -28 -32 -36 -40 -44 -48 -52 +52"],
] as const;

const pages = [
  ["Yleistä", "General info"],
  ["Aikataulu", "Schedule"],
  ["Punnitus", "Weigh-in"],
  ["Osallistumismaksu", "Entry fee & payment"],
  ["Matkat ja majoitus", "Travel & accommodation"],
  ["Yhteystiedot", "Contacts"],
] as const;

export async function insertDraft(tx: Tx, id: string, draft: NewCompetition, now: Date) {
  const base = slugBase(draft.name);
  // A numeric suffix may truncate a long base. Fetch all candidates in one
  // query, allowing room for the hyphen and a safe integer's digits.
  const { rows } = await tx.query<{ slug: string }>(
    "SELECT slug FROM competitions WHERE slug LIKE $1",
    [base.slice(0, 180) + "%"],
  );
  const slug = availableSlug(base, new Set(rows.map((row) => row.slug)));
  // A concurrent insert after our snapshot raises a serialization conflict
  // at repeatable read and the runner retries with the new set of slugs.
  const result = await tx.query(
    `INSERT INTO competitions (id, name, slug, level, status, starts_on, ends_on, created_at, updated_at)
     VALUES ($1, $2, $3, $4, 'draft', $5, $6, $7, $7) ON CONFLICT (slug) DO NOTHING`,
    [id, draft.name, slug, draft.level, draft.startsOn, draft.endsOn, now],
  );
  if (result.rowCount !== 1) throw new Error("Competition draft was not saved");
  return slug;
}

// One parameterized insert per child table.
async function insertRows(tx: Tx, insert: string, rows: unknown[][]) {
  let parameter = 0;
  const tuples = rows.map((row) => "(" + row.map(() => "$" + String(++parameter)).join(", ") + ")");
  await tx.query(insert + " VALUES " + tuples.join(", "), rows.flat());
}

export async function insertCategories(tx: Tx, id: string, nextId: () => string, now: Date) {
  const weights: unknown[][] = [];
  const rows = categories.map(([code, fi, en, min, max, gender, labels], index) => {
    const categoryId = nextId();
    labels
      .split(" ")
      .forEach((label, position) => weights.push([nextId(), categoryId, position + 1, label]));
    return [categoryId, id, index + 1, "individual", code, fi, en, min, max, gender, now, now];
  });
  await insertRows(
    tx,
    `INSERT INTO categories
    (id, competition_id, position, entry_type, code, name_fi, name_en, min_age, max_age, gender, created_at, updated_at)`,
    rows,
  );
  await insertRows(
    tx,
    "INSERT INTO category_weight_classes (id, category_id, position, label)",
    weights,
  );
}

export async function insertDraftPages(tx: Tx, id: string, nextId: () => string, now: Date) {
  await insertRows(
    tx,
    `INSERT INTO pages
    (id, competition_id, position, slug, title_fi, title_en, status, created_at, updated_at)`,
    pages.map(([fi, en], index) => [
      nextId(),
      id,
      index + 1,
      slugBase(fi),
      fi,
      en,
      "draft",
      now,
      now,
    ]),
  );
}

export interface CreationKey {
  actorAccountId: string;
  operation: "competition.create" | "competition.create_kv";
  key: string;
}

export async function previousCreation(tx: Tx, key: CreationKey) {
  const { rows } = await tx.query<{
    id: string;
    request_body: string;
    response_body: string;
    updated_at: Date;
  }>(
    `SELECT id, request_body, response_body, updated_at FROM competition_creation_results
       WHERE actor_account_id = $1 AND operation = $2 AND request_key = $3`,
    [key.actorAccountId, key.operation, key.key],
  );
  return rows[0];
}

export async function rememberCreation(
  tx: Tx,
  key: CreationKey,
  nextId: () => string,
  expiredId: string | undefined,
  request: string,
  response: string,
  now: Date,
) {
  if (expiredId) {
    await tx.query(
      `UPDATE competition_creation_results
      SET request_body = $2, response_body = $3, updated_at = $4 WHERE id = $1`,
      [expiredId, request, response, now],
    );
    return;
  }
  // An invisible concurrent winner raises 40001 at repeatable read. The retry
  // finds that winner's original result even if the two names were different.
  const result = await tx.query(
    `INSERT INTO competition_creation_results
    (id, actor_account_id, operation, request_key, request_body, response_body, created_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
    ON CONFLICT (actor_account_id, operation, request_key) DO NOTHING`,
    [nextId(), key.actorAccountId, key.operation, key.key, request, response, now],
  );
  if (result.rowCount !== 1) throw new Error("Competition creation result was not saved");
}
