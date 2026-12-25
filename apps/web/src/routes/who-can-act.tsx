// "Who can act for me" (ux-brief.md F6, features/delegations.md §5): the user's own at
// /omat/kuka-voi-toimia, and a child's at /omat/henkilot/:personId/kuka-voi-toimia. Rendered in
// the browser: everything on it depends on the session.
import { useContext } from "react";
import { Link, Skeleton } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { WhoCanAct } from "../components/who-can-act/WhoCanAct";
import { webConfig } from "../lib/config.server";
import { accountPath, omatPath, profilePath, type PageHandle } from "../lib/navigation";
import { SessionContext } from "../lib/session";
import type { Route } from "./+types/who-can-act";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale, params }) =>
    params["personId"] === undefined
      ? { href: omatPath(locale), name: "omat.title" }
      : { href: profilePath(locale, params["personId"]), name: "profile.title" },
};

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

export default function WhoCanActPage({ params }: Route.ComponentProps) {
  const t = useTranslations("whoCanAct");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const account = context?.session?.account;
  const personId = params.personId ?? account?.person.id;
  const isOwn = personId !== undefined && personId === account?.person.id;
  const title = params.personId === undefined || isOwn ? t("ownTitle") : t("title");

  return (
    <div className="mx-auto flex max-w-page flex-col gap-5 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{title}</title>
      <div className="flex min-w-0 flex-col gap-5 lg:w-1/2">
        <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
          {title}
        </h1>
        {context?.restoring ? (
          <Skeleton label={t("loading")} />
        ) : !account || !personId ? (
          <p>
            {t("signInFirst")} <Link href={accountPath(locale)}>{t("toSignIn")}</Link>
          </p>
        ) : (
          <WhoCanAct key={`${account.accountId}/${personId}`} personId={personId} isOwn={isOwn} />
        )}
      </div>
    </div>
  );
}
