// The competition video page (features/competitions.md §4 getCompetitionVideo; features/competition-staff-video.md BR-CMP-026,
// BR-CMP-027): which stream addresses are accepted, and the embed address derived from each.
// Pure functions; the route runs the query.

export type VideoLayout = "grid" | "single_with_selector";
export type VideoProvider = "youtube" | "vimeo";

export interface VideoEmbed {
  readonly provider: VideoProvider;
  /** The player address. YouTube uses its privacy-enhanced domain (BR-PRV-013). */
  readonly embedUrl: string;
}

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "youtu.be"]);
const VIMEO_HOSTS = new Set(["vimeo.com", "player.vimeo.com"]);
/** A YouTube video ID: 11 characters of the URL-safe Base64 alphabet. */
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{1,12}$/;
/** The private-link hash of an unlisted Vimeo video. */
const VIMEO_HASH = /^[0-9a-f]{6,20}$/;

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

/** The ID of the one YouTube video the address names, or null. */
function youtubeId(url: URL): string | null {
  const segments = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") {
    id = segments.length === 1 ? segments[0] : null;
  } else if (segments.length === 1 && segments[0] === "watch") {
    id = url.searchParams.get("v");
  } else if (segments.length === 2 && ["live", "embed", "shorts"].includes(segments[0] ?? "")) {
    id = segments[1];
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

/** The ID and optional private hash of the one Vimeo video the address names, or null. */
function vimeoVideo(url: URL): { id: string; hash: string | null } | null {
  const segments = url.pathname.split("/").filter(Boolean);
  let id: string | undefined;
  let hash: string | null = null;
  if (url.hostname === "player.vimeo.com") {
    if (segments.length !== 2 || segments[0] !== "video") return null;
    id = segments[1];
    hash = url.searchParams.get("h");
  } else if (segments.length === 1 || segments.length === 2) {
    id = segments[0];
    hash = segments[1] ?? null;
  }
  if (!id || !VIMEO_ID.test(id)) return null;
  if (hash !== null && !VIMEO_HASH.test(hash)) return null;
  return { id, hash };
}

/**
 * The embed address of a stream URL (BR-CMP-026), or null when the URL is not an `https` address
 * on YouTube or Vimeo that names one video. YouTube embeds use youtube-nocookie.com; Vimeo embeds
 * ask Vimeo not to track the viewer (`dnt=1`).
 */
export function videoEmbed(address: string): VideoEmbed | null {
  const url = parseHttps(address);
  if (!url) return null;
  if (YOUTUBE_HOSTS.has(url.hostname)) {
    const id = youtubeId(url);
    return id
      ? { provider: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}` }
      : null;
  }
  if (VIMEO_HOSTS.has(url.hostname)) {
    const video = vimeoVideo(url);
    if (!video) return null;
    const query = new URLSearchParams({ dnt: "1" });
    if (video.hash) query.set("h", video.hash);
    return {
      provider: "vimeo",
      embedUrl: `https://player.vimeo.com/video/${video.id}?${query.toString()}`,
    };
  }
  return null;
}
