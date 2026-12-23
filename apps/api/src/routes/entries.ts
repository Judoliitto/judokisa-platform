// Entries (features/registration.md §4). Reading one entry is `registration.view`: the caller
// covers it through a participant (`own`, `club`), its competition (`competition`) or `all`
// (authorization.md §5.1). Everyone else gets the same 404 as for an ID that does not exist.
import { createEntries, createEntriesScope } from "../registration/create-entries.ts";
import { entryScope } from "../registration/entry-access.ts";
import { getEntry } from "../registration/get-entry.ts";
import { listMyEntries } from "../registration/my-entries.ts";
import { registrationOptions, registrationOptionsScope } from "../registration/options.ts";
import { promoteEntry } from "../registration/promote-entry.ts";
import { updateEntry } from "../registration/update-entry.ts";
import { withdrawEntry } from "../registration/withdraw-entry.ts";
import { defineRoute } from "../route.ts";

export const entryRoutes = [
  defineRoute({
    operationId: "getRegistrationOptions",
    method: "get",
    path: "/competitions/{competitionId}/registration-options",
    permission: "registration.create",
    cache: "private",
    scope: registrationOptionsScope,
    handler: registrationOptions,
  }),
  defineRoute({
    operationId: "createEntries",
    method: "post",
    path: "/competitions/{competitionId}/entries",
    permission: "registration.create",
    scope: createEntriesScope,
    handler: createEntries,
  }),
  defineRoute({
    operationId: "getEntry",
    method: "get",
    path: "/entries/{entryId}",
    permission: "registration.view",
    cache: "private",
    scope: entryScope,
    handler: getEntry,
  }),
  defineRoute({
    operationId: "listMyEntries",
    method: "get",
    path: "/me/entries",
    permission: "registration.view",
    cache: "private",
    // The registrant side only: staff see a competition's entries in its own list.
    list: ["own", "club"],
    handler: listMyEntries,
  }),
  defineRoute({
    operationId: "updateEntry",
    method: "patch",
    path: "/entries/{entryId}",
    permission: "registration.edit",
    scope: entryScope,
    handler: updateEntry,
  }),
  defineRoute({
    operationId: "withdrawEntry",
    method: "post",
    path: "/entries/{entryId}/withdraw",
    permission: "registration.edit",
    scope: entryScope,
    handler: withdrawEntry,
  }),
  defineRoute({
    operationId: "promoteEntry",
    method: "post",
    path: "/entries/{entryId}/promote",
    permission: "registration.manage_waitlist",
    // Staff only, and a Competition Responsible sees the entry (authorization.md §10, Q93).
    deniedStatus: 403,
    scope: entryScope,
    handler: promoteEntry,
  }),
];
