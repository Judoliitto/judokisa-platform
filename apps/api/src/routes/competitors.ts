// The public competitor list (features/registration.md §4). Public: the same for every caller.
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
];
