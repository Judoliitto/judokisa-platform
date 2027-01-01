// The route table: every operation the API serves. A domain module exports its routes from
// its own file in this folder (e.g. `competitions.ts`) and is listed here. The router
// (app.ts) authorizes each one before its handler runs; the contract test checks each
// against specs/api/openapi.yaml.
import type { Route } from "../route.ts";
import { clubRoutes } from "./clubs.ts";
import { competitionRoutes } from "./competitions.ts";
import { competitorRoutes } from "./competitors.ts";
import { entryRoutes } from "./entries.ts";

import { identityRoutes } from "./identity.ts";
import { accountRoutes } from "./accounts.ts";
import { accountAdministrationRoutes } from "./account-administration.ts";
import { claimInvitationRoutes } from "./claim-invitations.ts";
import { personRoutes } from "./persons.ts";
import { delegationRoutes } from "./delegations.ts";
import { resultRoutes } from "./results.ts";
import { searchRoutes } from "./search.ts";
import { adminTaskRoutes } from "./admin-tasks.ts";
import { userPageRoutes } from "./user-page.ts";
import { userSearchRoutes } from "./user-search.ts";
import { apiDescriptionRoutes } from "./api-description.ts";
import { healthRoutes } from "./health.ts";
export const routes: readonly Route[] = [
  ...identityRoutes,
  ...accountRoutes,
  ...accountAdministrationRoutes,
  ...claimInvitationRoutes,
  ...personRoutes,
  ...delegationRoutes,
  ...competitionRoutes,
  ...clubRoutes,
  ...entryRoutes,
  ...competitorRoutes,
  ...resultRoutes,
  ...searchRoutes,
  ...userSearchRoutes,
  ...userPageRoutes,
  ...adminTaskRoutes,
  ...apiDescriptionRoutes(() => routes),
  ...healthRoutes,
];
