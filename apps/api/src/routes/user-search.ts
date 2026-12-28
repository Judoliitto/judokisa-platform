import { defineRoute } from "../route.ts";
import { searchUsers } from "../users/search.ts";

export const userSearchRoutes = [
  defineRoute({
    operationId: "searchUsers",
    method: "post",
    path: "/users/search",
    permission: "user.manage",
    // AC-ADM-003: there is no record to hide, so a signed-in caller without the right gets 403.
    deniedStatus: 403,
    handler: searchUsers,
  }),
];
