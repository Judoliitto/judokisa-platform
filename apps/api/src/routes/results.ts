// Module `results-interface` (features/results-interface.md §4).
import { getClassResults, getClubMedals, listCompetitionResults } from "../results/public-http.ts";
import { listResultsUploads, uploadResults, uploadScope } from "../results/upload-http.ts";
import { defineRoute } from "../route.ts";

export const resultRoutes = [
  defineRoute({
    operationId: "listCompetitionResults",
    method: "get",
    path: "/competitions/{competitionId}/results",
    permission: "competition.view_public",
    cache: "public-live",
    handler: listCompetitionResults,
  }),
  defineRoute({
    operationId: "getClassResults",
    method: "get",
    path: "/competitions/{competitionId}/results/{classKey}",
    permission: "competition.view_public",
    cache: "public-live",
    publicApi: "app-key",
    handler: getClassResults,
  }),
  defineRoute({
    operationId: "getClubMedals",
    method: "get",
    path: "/competitions/{competitionId}/club-medals",
    permission: "competition.view_public",
    cache: "public-live",
    handler: getClubMedals,
  }),
  defineRoute({
    operationId: "uploadResults",
    method: "post",
    path: "/competitions/{competitionId}/results-uploads",
    permission: "results.upload",
    viewPermission: "results.view_upload_status",
    upload: true,
    scope: uploadScope,
    handler: uploadResults,
  }),
  defineRoute({
    operationId: "listResultsUploads",
    method: "get",
    path: "/competitions/{competitionId}/results-uploads",
    permission: "results.view_upload_status",
    cache: "private",
    scope: uploadScope,
    handler: listResultsUploads,
  }),
];
