import { data } from "react-router";
import { AdminOnly } from "../components/admin/AdminOnly";
import { GuardianRequests } from "../components/admin/GuardianRequests";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import type { PageHandle } from "../lib/navigation";
import type { Route } from "./+types/admin-requests";

export const handle: PageHandle = {
  section: "admin",
  listName: () => "admin.requests.title",
};

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return { today: finnishToday(webConfig.clock.now()) };
}

export default function AdminRequests({ loaderData }: Route.ComponentProps) {
  return (
    <AdminOnly>
      {(account) => <GuardianRequests key={account.accountId} today={loaderData.today} />}
    </AdminOnly>
  );
}
