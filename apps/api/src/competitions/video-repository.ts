import { uuidv7Generator, type Tx } from "@judokisa/db";
import type { VideoSettings } from "./video-settings.ts";

export async function loadVideoStreams(tx: Tx, id: string) {
  const { rows: streams } = await tx.query<{ tatamiNumber: number; url: string }>(
    `SELECT tatami_number AS "tatamiNumber", url FROM competition_video_streams
      WHERE competition_id = $1 ORDER BY tatami_number`,
    [id],
  );
  return streams;
}

export async function saveVideoSettings(tx: Tx, id: string, next: VideoSettings, now: Date) {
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
