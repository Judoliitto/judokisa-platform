// The public competitor list (features/registration.md §4) and competitor page
// (features/competitor-record.md §4). Public: the same for every caller.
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
];
