// exportJudoShiaiFile and getJudoShiaiExportState (features/registration-organizers.md BR-REG-114,
// BR-REG-120): the file for JudoShiai, a record of each download, and whether the file that would
// be generated now differs from the last one downloaded. The file is never stored, only its hash.
import { createHash } from "node:crypto";
import { uuidv7Generator, type Tx } from "@judokisa/db";
import { logId } from "@judokisa/log";
import { appendAudit } from "../audit.ts";
import { problem } from "../problem.ts";
import type { ApiResult, RequestContext } from "../route.ts";
import { judoShiaiCsv, type JudoShiaiRow } from "./judoshiai-csv.ts";

/**
 * The file as it would be now: the registered entries of the individual categories, in the order
 * they were made, so that the same competitors always give the same file.
 */
async function currentFile(db: Tx, competitionId: string): Promise<string> {
  const { rows } = await db.query<JudoShiaiRow & Record<string, unknown>>(
    `SELECT e.id AS "entryId", s.last_name AS "lastName", s.first_name AS "firstName",
            EXTRACT(YEAR FROM s.date_of_birth)::integer AS "birthYear",
            p.grade_snapshot AS grade, b.display_name AS club, s.nationality,
            k.code AS "categoryCode", e.weight_class AS "weightClass", s.gender
       FROM entries e
       JOIN categories k ON k.id = e.category_id
       JOIN entry_participants p ON p.entry_id = e.id
       JOIN persons s ON s.id = p.person_id
       LEFT JOIN clubs b ON b.id = p.club_id_snapshot
      WHERE e.competition_id = $1 AND e.status = 'registered' AND k.entry_type = 'individual'
      ORDER BY e.id`,
    [competitionId],
  );
  return judoShiaiCsv(rows);
}

const contentHash = (file: string) => createHash("sha256").update(file).digest("hex");

export async function exportJudoShiaiFile({
  principal,
  params,
  log,
  services: { db, clock, transactions },
}: RequestContext): Promise<ApiResult> {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const competitionId = params["competitionId"] ?? "";
  const { rows } = await db.query<{ slug: string }>("SELECT slug FROM competitions WHERE id = $1", [
    competitionId,
  ]);
  const slug = rows[0]?.slug;
  if (slug === undefined) throw problem(404, "not_found");

  // The record holds the hash of exactly the file that is answered.
  const file = await transactions.write("registration.judoshiai_export", async (tx) => {
    const content = await currentFile(tx, competitionId);
    const now = clock.now();
    await tx.query(
      `INSERT INTO judoshiai_exports
         (id, competition_id, exported_by_account_id, exported_at, content_hash,
          created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $4, $4)`,
      [
        uuidv7Generator({ now: () => now })(),
        competitionId,
        principal.accountId,
        now,
        contentHash(content),
      ],
    );
    await appendAudit(tx, {
      occurredAt: now,
      actorAccountId: principal.accountId,
      via: "staff",
      action: "judoshiai_file_downloaded",
      entityType: "competition",
      entityId: competitionId,
      before: null,
      after: null,
    });
    return content;
  });
  log.info("registration.judoshiai_exported", { competitionId: logId(competitionId) });

  return {
    file: { type: "text/csv; charset=utf-8", content: file },
    headers: {
      "content-disposition": `attachment; filename="judoshiai-${slug}.csv"`,
      "x-content-type-options": "nosniff",
    },
  };
}

interface LastDownloadRow extends Record<string, unknown> {
  exportedAt: Date;
  exportedBy: string;
  contentHash: string;
}

export async function getJudoShiaiExportState({
  params,
  services: { db },
}: RequestContext): Promise<ApiResult> {
  const competitionId = params["competitionId"] ?? "";
  const { rows } = await db.query<LastDownloadRow>(
    `SELECT x.exported_at AS "exportedAt", r.first_name || ' ' || r.last_name AS "exportedBy",
            x.content_hash AS "contentHash"
       FROM judoshiai_exports x
       JOIN accounts a ON a.id = x.exported_by_account_id
       JOIN persons r ON r.id = a.person_id
      WHERE x.competition_id = $1
      ORDER BY x.exported_at DESC, x.id DESC
      LIMIT 1`,
    [competitionId],
  );
  const last = rows[0];
  if (!last) return { body: { lastDownload: null, outOfDate: false } };
  return {
    body: {
      lastDownload: {
        downloadedAt: last.exportedAt.toISOString(),
        downloadedBy: { name: last.exportedBy },
      },
      outOfDate: contentHash(await currentFile(db, competitionId)) !== last.contentHash,
    },
  };
}
