import { problem } from "../problem.ts";
import type { RequestContext } from "../route.ts";
import { choice, integer, invalid, object, text } from "./edit-input.ts";
import { managedResponse, requireIfMatch } from "./managed-http.ts";
import {
  applyVideoSettings,
  duplicateTatamiIndex,
  validStreamUrl,
  type VideoSettings,
} from "./video-settings.ts";
import type { VideoLayout } from "./video.ts";

function stream(value: unknown, index: number) {
  const path = "streams/" + String(index);
  const input = object(value, ["tatamiNumber", "url"]);
  const tatamiNumber = integer(1, 4)(input.tatamiNumber, path + "/tatamiNumber");
  const url = text(500)(input.url, path + "/url");
  if (!validStreamUrl(url)) invalid(path + "/url");
  return { tatamiNumber, url };
}

/** The request body, streams in request order. The limit from `tatami_count` is checked on save. */
function parseVideoSettings(body: unknown): VideoSettings {
  const input = object(body, ["layout", "streams", "blocks"]);
  const layout = choice(["grid", "single_with_selector"])(input.layout, "layout") as VideoLayout;
  if (!Array.isArray(input.streams) || input.streams.length > 4) invalid("streams");
  const streams = input.streams.map(stream);
  const duplicate = duplicateTatamiIndex(streams);
  if (duplicate !== -1) invalid("streams/" + String(duplicate) + "/tatamiNumber");
  // Blocks wait for the info page block types (BR-CMP-027).
  const { blocks } = input;
  if (blocks !== undefined && !(Array.isArray(blocks) && blocks.length === 0)) invalid("blocks");
  return { layout, streams };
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
  const edit = {
    actor: principal,
    competitionId: params.competitionKey ?? "",
    ifMatch: requireIfMatch(ifMatch),
  };
  const settings = parseVideoSettings(body);
  const result = await applyVideoSettings(transactions, clock, edit, settings);
  if (result.outcome === "unknown_tatami")
    invalid("streams/" + String(result.index) + "/tatamiNumber");
  return managedResponse(principal, result);
}
