// The video page's settings as the Video tab edits them (features/competition-staff-video.md,
// BR-CMP-026, BR-CMP-027, openapi VideoSettings). The tab holds one address per tatami and saves
// the whole list at once. Pure functions, so they can be tested without rendering.
import type { components } from "@judokisa/api-client";

export type VideoSettings = components["schemas"]["VideoSettings"];
export type VideoLayout = components["schemas"]["VideoLayout"];
export type VideoStream = VideoSettings["streams"][number];

/** A tatami has at most four streams (BR-CMP-026). */
export const MAX_TATAMI = 4;

export const LAYOUTS: readonly VideoLayout[] = ["grid", "single_with_selector"];

/** The hosts BR-CMP-026 accepts, with the provider each belongs to. */
const PROVIDER_BY_HOST: Record<string, "YouTube" | "Vimeo"> = {
  "youtube.com": "YouTube",
  "www.youtube.com": "YouTube",
  "youtu.be": "YouTube",
  "vimeo.com": "Vimeo",
  "player.vimeo.com": "Vimeo",
};

/**
 * The provider of an address that Judokisa accepts: `https` on one of the hosts above. Null for
 * anything else, including an address that is not a URL at all.
 */
export function providerOf(address: string): "YouTube" | "Vimeo" | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  return PROVIDER_BY_HOST[url.hostname] ?? null;
}

export interface TatamiDraft {
  tatami: number;
  /** The address as typed, trimmed; empty when the tatami has no stream. */
  url: string;
}

/** One field per tatami the competition has, up to four (BR-CMP-026). */
export function tatamiCountShown(tatamiCount: number | null): number {
  return Math.min(Math.max(tatamiCount ?? 0, 0), MAX_TATAMI);
}

/** The drafts for tatami 1 to `count`, filled from the saved streams. */
export function draftTatami(streams: readonly VideoStream[], count: number): TatamiDraft[] {
  return Array.from({ length: count }, (_, index) => {
    const tatami = index + 1;
    const stream = streams.find((each) => each.tatamiNumber === tatami);
    return { tatami, url: stream?.url ?? "" };
  });
}

/** Tatami numbers whose address is not accepted. Empty addresses are fine: no stream. */
export function invalidTatami(drafts: readonly TatamiDraft[]): number[] {
  return drafts
    .filter((draft) => draft.url.trim() !== "" && providerOf(draft.url.trim()) === null)
    .map((draft) => draft.tatami);
}

/** The request's streams: only the tatami with an address, in tatami order. */
export function streamsOf(drafts: readonly TatamiDraft[]): VideoStream[] {
  return drafts
    .filter((draft) => draft.url.trim() !== "")
    .map((draft) => ({ tatamiNumber: draft.tatami, url: draft.url.trim() }));
}
