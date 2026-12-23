// getEntry (features/registration.md BR-REG-021): one entry as the caller sees it.
import { problem } from "../problem.ts";
import type { ApiResult, RequestContext } from "../route.ts";
import { loadEntryView } from "./entry-view.ts";

export async function getEntry({
  principal,
  params,
  services: { db, clock },
}: RequestContext): Promise<ApiResult> {
  if (principal.kind !== "account") throw problem(404, "not_found");
  const entry = await loadEntryView(db, principal, params["entryId"] ?? "", clock.now());
  if (!entry) throw problem(404, "not_found");
  return { body: entry, headers: { etag: entry.version } };
}
