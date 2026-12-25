// The profile screen (ux-brief.md F4, features/identity-accounts.md §5 "My profile"): the user's
// own at /omat/tiedot, and a person they act for at /omat/henkilot/:personId, under My people. Rendered in the
// browser: everything on it depends on the session.
import { useCallback, useContext, useEffect, useState } from "react";
import { Button, Link, Notice, Skeleton } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { ProfileForm } from "../components/profile/ProfileForm";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import type { Locale } from "../i18n/locale";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import { myPeoplePath } from "../lib/my-people";
import {
  accountPath,
  omatPath,
  whoCanActPath,
  type BackTarget,
  type PageHandle,
} from "../lib/navigation";
import type { Person } from "../lib/profile";
import { SessionContext } from "../lib/session";
import type { Route } from "./+types/profile";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale, params }) => above(locale, params["personId"]),
};

/** Another person's profile is under My people; the user's own is under Omat. */
function above(locale: Locale, personId: string | undefined): BackTarget {
  return personId === undefined
    ? { href: omatPath(locale), name: "omat.title" }
    : { href: myPeoplePath(locale), name: "myPeople.title" };
}

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return { today: finnishToday(webConfig.clock.now()) };
}

export default function Profile({ params, loaderData }: Route.ComponentProps) {
  const t = useTranslations("profile");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const account = context?.session?.account;
  const personId = params.personId ?? account?.person.id;
  const isOwn = personId !== undefined && personId === account?.person.id;
  const title = params.personId === undefined || isOwn ? t("ownTitle") : t("title");

  return (
    <div className="mx-auto flex max-w-page flex-col gap-5 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{title}</title>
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
        <LoadedPerson
          key={`${account.accountId}/${personId}`}
          personId={personId}
          isOwn={isOwn}
          today={loaderData.today}
          cancelHref={above(locale, params.personId).href}
        />
      )}
    </div>
  );
}

function LoadedPerson({
  personId,
  isOwn,
  today,
  cancelHref,
}: {
  personId: string;
  isOwn: boolean;
  today: string;
  cancelHref: string;
}) {
  const t = useTranslations("profile");
  const locale = useLocale();
  const call = useAuthorized();
  const [state, setState] = useState<Person | "failed" | "missing" | "hidden" | null>(null);

  const read = useCallback(async (): Promise<Person | "failed" | "missing"> => {
    try {
      const { data: person, response } = await call((headers) =>
        browserApi.GET("/persons/{personId}", { headers, params: { path: { personId } } }),
      );
      // An address that isn't an ID and a person the user may not see look the same.
      if (response.status === 404 || response.status === 400) return "missing";
      return person ?? "failed";
    } catch {
      return "failed";
    }
  }, [call, personId]);

  useEffect(() => {
    let active = true;
    void read().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [read]);

  if (state === null) return <Skeleton label={t("loading")} />;
  const toOmat = <Link href={omatPath(locale)}>{t("toOmat")}</Link>;
  if (state === "missing") {
    return (
      <Notice tone="error" size="compact" title={t("notFound")} isLive>
        {toOmat}
      </Notice>
    );
  }
  if (state === "hidden") {
    return (
      <Notice tone="info" size="compact" title={t("savedNoAccessTitle")} isLive>
        {t("savedNoAccess")} {toOmat}
      </Notice>
    );
  }
  if (state === "failed") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{t("loadFailed")}</p>
        <Button
          variant="secondary"
          onPress={() => {
            setState(null);
            void read().then(setState);
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }
  return (
    <>
      <p>
        <Link variant="standalone" href={whoCanActPath(locale, isOwn ? undefined : personId)}>
          {t(isOwn ? "whoCanActOwn" : "whoCanAct")}
        </Link>
      </p>
      <ProfileForm
        person={state}
        isOwn={isOwn}
        today={today}
        cancelHref={cancelHref}
        onPerson={setState}
        reread={async () => {
          const next = await read();
          // A passing failure keeps the form and what was typed.
          if (next !== "failed") setState(next);
          return typeof next === "string" ? null : next;
        }}
      />
    </>
  );
}
