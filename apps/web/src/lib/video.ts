// The video page's settings as the Video tab edits them (features/competition-staff-video.md,
// BR-CMP-026, BR-CMP-027, openapi VideoSettings). The tab holds one address per tatami and saves
// the whole list at once. Pure functions, so they can be tested without rendering.
//
// The address rule mirrors `videoEmbed` in apps/api/src/competitions/video.ts: keep the two in
// step. The API has the final word; the client uses the same rule so that a refused address is
// shown on its field, with the reason, before anything is sent.
import type { components } from "@judokisa/api-client";

export type VideoSettings = components["schemas"]["VideoSettings"];
export type VideoLayout = components["schemas"]["VideoLayout"];
export type VideoStream = VideoSettings["streams"][number];

/** A tatami has at most four streams (BR-CMP-026). */
export const MAX_TATAMI = 4;

export const LAYOUTS: readonly VideoLayout[] = ["grid", "single_with_selector"];

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "youtu.be"]);
const VIMEO_HOSTS = new Set(["vimeo.com", "player.vimeo.com"]);
/** A YouTube video ID: 11 characters of the URL-safe Base64 alphabet. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{1,12}$/;
/** The private-link hash of an unlisted Vimeo video. */
const VIMEO_HASH = /^[0-9a-f]{6,20}$/;

export type AddressCheck =
  | { provider: "YouTube" | "Vimeo" }
  /** Not an https address on YouTube or Vimeo. */
  | { problem: "host" }
  /** On YouTube or Vimeo, but not an address that names one video. */
  | { problem: "video" };

function parseHttps(address: string): URL | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return null;
  if (url.port !== "") return null;
  return url;
}

function youtubeNamesVideo(url: URL): boolean {
  const segments = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") {
    id = segments.length === 1 ? segments[0] : null;
  } else if (segments.length === 1 && segments[0] === "watch") {
    id = url.searchParams.get("v");
  } else if (segments.length === 2 && ["live", "embed", "shorts"].includes(segments[0] ?? "")) {
    id = segments[1];
  }
  return id !== null && id !== undefined && YOUTUBE_ID.test(id);
}

function vimeoNamesVideo(url: URL): boolean {
  const segments = url.pathname.split("/").filter(Boolean);
  let id: string | undefined;
  let hash: string | null = null;
  if (url.hostname === "player.vimeo.com") {
    if (segments.length !== 2 || segments[0] !== "video") return false;
    id = segments[1];
    hash = url.searchParams.get("h");
  } else if (segments.length === 1 || segments.length === 2) {
    id = segments[0];
    hash = segments[1] ?? null;
  }
  if (!id || !VIMEO_ID.test(id)) return false;
  return hash === null || VIMEO_HASH.test(hash);
}

/** Whether a tatami's address is accepted, and for what reason it is not (BR-CMP-026). */
export function checkAddress(address: string): AddressCheck {
  const url = parseHttps(address.trim());
  if (!url) return { problem: "host" };
  if (YOUTUBE_HOSTS.has(url.hostname)) {
    return youtubeNamesVideo(url) ? { provider: "YouTube" } : { problem: "video" };
  }
  if (VIMEO_HOSTS.has(url.hostname)) {
    return vimeoNamesVideo(url) ? { provider: "Vimeo" } : { problem: "video" };
  }
  return { problem: "host" };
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

export interface InvalidTatami {
  tatami: number;
  problem: "host" | "video";
}

/** The tatami whose address is refused, and why. Empty addresses are fine: no stream. */
export function invalidTatami(drafts: readonly TatamiDraft[]): InvalidTatami[] {
  return drafts.flatMap((draft) => {
    if (draft.url.trim() === "") return [];
    const check = checkAddress(draft.url);
    return "problem" in check ? [{ tatami: draft.tatami, problem: check.problem }] : [];
  });
}

/** The request's streams: only the tatami with an address, in tatami order. */
export function streamsOf(drafts: readonly TatamiDraft[]): VideoStream[] {
  return drafts
    .filter((draft) => draft.url.trim() !== "")
    .map((draft) => ({ tatamiNumber: draft.tatami, url: draft.url.trim() }));
}
