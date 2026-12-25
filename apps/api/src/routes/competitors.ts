// The public competitor list (features/registration.md §4) and competitor page, the same for every
// caller, and the private record (features/competitor-record.md §4).
import { getCompetitorRecord, recordScope } from "../records/private-record.ts";
import { getCompetitorPage } from "../records/public-page.ts";
import { listPublicCompetitors } from "../registration/public-competitors.ts";
import { defineRoute } from "../route.ts";

export const competitorRoutes = [
  defineRoute({
    operationId: "listPublicCompetitors",
    method: "get",
    path: "/competitions/{competitionKey}/competitors",
    permission: "competition.view_public",
    cache: "public-slow",
    handler: listPublicCompetitors,
  }),
  defineRoute({
    operationId: "getCompetitorPage",
    method: "get",
    path: "/competitors/{personId}",
    permission: "competitor_page.view_public",
    cache: "public-live",
    handler: getCompetitorPage,
  }),
  defineRoute({
    operationId: "getCompetitorRecord",
    method: "get",
    path: "/persons/{personId}/record",
    permission: "competitor_record.view_full",
    cache: "private",
    scope: recordScope,
    handler: getCompetitorRecord,
  }),
];
