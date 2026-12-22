// updateCompetitionVideo (features/competitions.md §4; features/competition-staff-video.md BR-CMP-026, BR-CMP-027): the whole video
// page settings, the layout and at most one stream per tatami, replaced under the competition's
// version. Allowed in every status, so recordings can replace live streams (BR-CMP-023).
import { isDeepStrictEqual } from "node:util";
import type { AccountPrincipal } from "@judokisa/authz";
import type { Clock, TransactionRunner } from "@judokisa/db";
import { saveVideoSettings } from "./video-repository.ts";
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

export function validStreamUrl(url: string) {
  // The URL parser forgives spaces and line breaks; the stored address must not have them.
  return !/[\s\p{Cc}]/u.test(url) && videoEmbed(url) !== null;
}

export function duplicateTatamiIndex(streams: Stream[]) {
  const seen = new Set<number>();
  return streams.findIndex(({ tatamiNumber }) => {
    if (seen.has(tatamiNumber)) return true;
    seen.add(tatamiNumber);
    return false;
  });
}

// The edit has already bumped the parent version. Abort the transaction before returning a failure.
class UnknownTatami extends Error {
  readonly index: number;
  constructor(index: number) {
    super("Unknown tatami");
    this.index = index;
  }
}

export function applyVideoSettings(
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
        if (tatamiNumber > (current.tatamiCount ?? 0)) throw new UnknownTatami(index);
      });
      if (isDeepStrictEqual(current.video, next)) return { before: {}, after: {} };
      await saveVideoSettings(tx, edit.competitionId, next, now);
      return { before: { video: current.video }, after: { video: next } };
    },
  }).catch((error: unknown) => {
    if (error instanceof UnknownTatami)
      return { outcome: "unknown_tatami" as const, index: error.index };
    throw error;
  });
}
