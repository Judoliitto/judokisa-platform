// Module `results-interface` (features/results-interface.md §4).
import { listResultsUploads, uploadResults, uploadScope } from "../results/upload-http.ts";
import { defineRoute } from "../route.ts";

export const resultRoutes = [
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
