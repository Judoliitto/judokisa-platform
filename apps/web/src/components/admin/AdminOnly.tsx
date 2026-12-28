// Every page of the administration (features/admin.md §5, BR-ADM-017): what it shows depends on
// the session, so it is drawn in the browser. Anyone but an Administrator gets the ordinary "not
// found" page, and nothing of the page behind it is read. This is for clarity only: the backend
// decides every request (hard rule 1).
import { useContext, type ReactNode } from "react";
import { Skeleton } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { mayAdminister } from "../../lib/navigation";
import { SessionContext, type Session } from "../../lib/session";
import { NotFoundPage } from "../ErrorPage";

export function AdminOnly({ children }: { children: (account: Session["account"]) => ReactNode }) {
  const t = useTranslations("admin");
  const context = useContext(SessionContext);
  const account = context?.session?.account;

  if (context?.restoring) {
    return (
      <AdminPage>
        <Skeleton label={t("loading")} />
      </AdminPage>
    );
  }
  if (!account || !mayAdminister(account.roles)) return <NotFoundPage />;
  return children(account);
}

export function AdminPage({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-page min-w-0 flex-col gap-6 px-4 py-6 hyphens-auto wrap-anywhere lg:px-10 lg:py-10">
      {children}
    </div>
  );
}
