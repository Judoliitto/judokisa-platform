// A person's page for Administrators (features/admin.md §5, design/admin-users-mockup.html).
// The address has only the person's ID, and the title no name: both stay in the browser's
// history.
import { data } from "react-router";
import { AdminOnly } from "../components/admin/AdminOnly";
import { PersonPage } from "../components/admin/PersonPage";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import { adminPath, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/admin-person";

export const handle: PageHandle = {
  section: "admin",
  returnsToList: true,
  back: ({ locale }) => ({ href: adminPath(locale), name: "admin.users.title" }),
};

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return { today: finnishToday(webConfig.clock.now()) };
}

export default function AdminPerson({ params, loaderData }: Route.ComponentProps) {
  return (
    <AdminOnly>
      {(account) => (
        <PersonPage
          key={`${account.accountId}/${params.personId}`}
          personId={params.personId}
          viewerId={account.person.id}
          today={loaderData.today}
        />
      )}
    </AdminOnly>
  );
}
