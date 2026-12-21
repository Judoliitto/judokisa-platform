// updateCompetitionVideo (features/competitions.md §4; features/competition-staff-video.md BR-CMP-026, BR-CMP-027): the whole video
// page settings, the layout and at most one stream per tatami, replaced under the competition's
// version. Allowed in every status, so recordings can replace live streams (BR-CMP-023).
import { isDeepStrictEqual } from "node:util";
import type { AccountPrincipal } from "@judokisa/authz";
import {
  TransactionConflictError,
  uuidv7Generator,
  type Clock,
  type TransactionRunner,
  type Tx,
} from "@judokisa/db";
import { problem } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import { choice, integer, invalid, object, text } from "./edit-input.ts";
import { managedResponse, requireIfMatch } from "./managed-http.ts";
import { loadManagedCompetition } from "./managed-repository.ts";
import { editCompetition } from "./management.ts";
import { videoEmbed, type VideoLayout } from "./video.ts";

interface Stream {
  tatamiNumber: number;
  url: string;
}
export interface VideoSettings {
  layout: VideoLayout;
  streams: Stream[];
}

function stream(value: unknown, index: number): Stream {
  const path = "streams/" + String(index);
  const input = object(value, ["tatamiNumber", "url"]);
  const tatamiNumber = integer(1, 4)(input.tatamiNumber, path + "/tatamiNumber");
  const url = text(500)(input.url, path + "/url");
  // The URL parser forgives spaces and line breaks; the stored address must not have them.
  if (/[\s\p{Cc}]/u.test(url) || !videoEmbed(url)) invalid(path + "/url");
  return { tatamiNumber, url };
}

/** The request body, streams in tatami order. The limit from `tatami_count` is checked on save. */
export function parseVideoSettings(body: unknown): VideoSettings {
  const input = object(body, ["layout", "streams", "blocks"]);
  const layout = choice(["grid", "single_with_selector"])(input.layout, "layout") as VideoLayout;
  if (!Array.isArray(input.streams) || input.streams.length > 4) invalid("streams");
  const streams = input.streams.map(stream);
  const tatamis = new Set<number>();
  streams.forEach(({ tatamiNumber }, index) => {
    if (tatamis.has(tatamiNumber)) invalid("streams/" + String(index) + "/tatamiNumber");
    tatamis.add(tatamiNumber);
  });
  // Blocks wait for the info page block types (BR-CMP-027).
  const { blocks } = input;
  if (blocks !== undefined && !(Array.isArray(blocks) && blocks.length === 0)) invalid("blocks");
  return { layout, streams };
}

async function save(tx: Tx, id: string, next: VideoSettings, now: Date) {
  await tx.query("UPDATE competitions SET video_layout = $2 WHERE id = $1", [id, next.layout]);
  await tx.query("DELETE FROM competition_video_streams WHERE competition_id = $1", [id]);
  const nextId = uuidv7Generator({ now: () => now });
  for (const { tatamiNumber, url } of next.streams) {
    await tx.query(
      `INSERT INTO competition_video_streams
         (id, competition_id, tatami_number, url, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $5)`,
      [nextId(), id, tatamiNumber, url, now],
    );
  }
}

function applyVideoSettings(
  transactions: TransactionRunner,
  clock: Clock,
  edit: { actor: AccountPrincipal; competitionId: string; ifMatch: string },
  settings: VideoSettings,
) {
  return editCompetition(transactions, clock, {
    ...edit,
    action: "video.manage",
    auditAction: "competition_video_changed",
    changesChildren: true,
    change: async (tx, now) => {
      const current = await loadManagedCompetition(tx, edit.competitionId, now);
      if (!current) throw new Error("Competition missing during edit");
      // Streams arrive in request order; compare and audit them in tatami order.
      const next = {
        layout: settings.layout,
        streams: settings.streams.toSorted((a, b) => a.tatamiNumber - b.tatamiNumber),
      };
      // BR-CMP-026. Without a tatami count no tatami exists to stream from.
      settings.streams.forEach(({ tatamiNumber }, index) => {
        if (tatamiNumber > (current.tatamiCount ?? 0))
          invalid("streams/" + String(index) + "/tatamiNumber");
      });
      if (isDeepStrictEqual(current.video, next)) return { before: {}, after: {} };
      await save(tx, edit.competitionId, next, now);
      return { before: { video: current.video }, after: { video: next } };
    },
  });
}

export async function updateCompetitionVideo({
  principal,
  params,
  body,
  services,
  ifMatch,
}: RequestContext) {
  if (principal.kind !== "account") throw problem(403, "forbidden");
  const { transactions, clock } = services;
  if (!transactions) throw problem(503, "service_unavailable");
  const edit = {
    actor: principal,
    competitionId: params.competitionKey ?? "",
    ifMatch: requireIfMatch(ifMatch),
  };
  const settings = parseVideoSettings(body);
  try {
    return managedResponse(await applyVideoSettings(transactions, clock, edit, settings));
  } catch (error) {
    if (error instanceof TransactionConflictError) throw problem(503, "service_unavailable");
    throw error;
  }
}
