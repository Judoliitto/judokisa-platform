import type { Tx } from "@judokisa/db";
import type { Database } from "../route.ts";
import { availableSlug, slugBase } from "./slug.ts";
import { publicCondition } from "./visibility-sql.ts";

// Numeric suffixes can truncate a long base. Include old public addresses so
// neither creation nor draft renames can break a bookmark (BR-CMP-015).
export async function draftSlug(tx: Tx, id: string, name: string) {
  const base = slugBase(name);
  const { rows } = await tx.query<{ slug: string }>(
    `SELECT slug FROM competitions WHERE slug LIKE $1 AND id <> $2
     UNION ALL SELECT slug FROM competition_slug_redirects WHERE slug LIKE $1`,
    [base.slice(0, 180) + "%", id],
  );
  return availableSlug(base, new Set(rows.map((row) => row.slug)));
}

export async function slugTaken(tx: Tx, newSlug: string) {
  const { rows } = await tx.query(
    `SELECT slug FROM competitions WHERE slug = $1
     UNION ALL SELECT slug FROM competition_slug_redirects WHERE slug = $1`,
    [newSlug],
  );
  return rows.length > 0;
}

export async function saveRedirect(tx: Tx, id: string, oldSlug: string) {
  await tx.query("INSERT INTO competition_slug_redirects (slug, competition_id) VALUES ($1, $2)", [
    oldSlug,
    id,
  ]);
}

export async function redirectTarget(db: Database, slug: string, hideCancelled: boolean) {
  const { rows } = await db.query<{ slug: string }>(
    `SELECT c.slug FROM competition_slug_redirects r JOIN competitions c ON c.id = r.competition_id
     WHERE r.slug = $1 AND ${publicCondition("c")} AND ($2 = false OR c.status <> 'cancelled')`,
    [slug, hideCancelled],
  );
  return rows[0]?.slug;
}
