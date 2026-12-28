// Ylläpito's Users page (features/admin.md §5, design/admin-users-mockup.html): the front page of
// the administration, so it has no Back.
import { data } from "react-router";
import { AdminOnly } from "../components/admin/AdminOnly";
import { UserSearch } from "../components/admin/UserSearch";
import { webConfig } from "../lib/config.server";
import type { PageHandle } from "../lib/navigation";

export const handle: PageHandle = { section: "admin" };

// Signing in exists only locally until the identity service is deployed, as for /kirjaudu.
export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

export default function AdminUsers() {
  return (
    <AdminOnly>
      {(account) => <UserSearch key={account.accountId} accountId={account.accountId} />}
    </AdminOnly>
  );
}
