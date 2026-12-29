// getEntry (features/registration.md BR-REG-021): one entry as the caller sees it.
import { recordOpenings } from "../persons/person-viewed.ts";
import { problem } from "../problem.ts";
import type { ApiResult, RequestContext } from "../route.ts";
import { entryIdOf } from "./entry-access.ts";
import { loadEntryView } from "./entry-view.ts";

export async function getEntry({
  principal,
  params,
  services,
}: RequestContext): Promise<ApiResult> {
  if (principal.kind !== "account") throw problem(404, "not_found");
  const { db, clock } = services;
  const entry = await loadEntryView(db, principal, entryIdOf({ params }), clock.now());
  if (!entry) throw problem(404, "not_found");
  const { view, opening } = entry;
  await recordOpenings(services, principal, "person", opening.personIds);
  return { body: view, headers: { etag: view.version } };
}
