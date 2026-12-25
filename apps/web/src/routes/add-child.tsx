// Add a child (F4; features/delegations.md §5). Opened from My people, or from a competition's
// registration, which it returns to. Rendered in the browser: everything depends on the session.
import { useContext } from "react";
import { Link, Skeleton } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { AddChildForm } from "../components/family/AddChildForm";
import { addChildReturnPath } from "../lib/add-child";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import { myPeoplePath } from "../lib/my-people";
import { accountPath, type PageHandle } from "../lib/navigation";
import { SessionContext } from "../lib/session";
import type { Route } from "./+types/add-child";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale, params }) => {
    const href = addChildReturnPath(locale, params["competition"]);
    // Back to a registration, whose competition this page doesn't read.
    return { href, name: href === myPeoplePath(locale) ? "myPeople.title" : "common.competition" };
  },
};

// Signing in exists only locally until the identity service is deployed, as for /kirjaudu.
export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return { today: finnishToday(webConfig.clock.now()) };
}

export default function AddChild({ params, loaderData }: Route.ComponentProps) {
  const t = useTranslations("addChild");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const accountId = context?.session?.account.accountId;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{t("title")}</title>
      <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
        {t("title")}
      </h1>
      {context?.restoring ? (
        <Skeleton label={t("loading")} />
      ) : !accountId ? (
        <p>
          {t("signInFirst")} <Link href={accountPath(locale)}>{t("toSignIn")}</Link>
        </p>
      ) : (
        <AddChildForm
          key={accountId}
          accountId={accountId}
          today={loaderData.today}
          returnPath={addChildReturnPath(locale, params.competition)}
        />
      )}
    </div>
  );
}
