// The private competitor record (features/competitor-record.md §5, BR-REC-005 to BR-REC-006): the
// user's own at /omat/historia, and that of a person they act for at
// /omat/henkilot/:personId/historia. Rendered in the browser: everything on it depends on the
// session, and nothing of it is in the server's page.
import { useContext, useEffect, useState, type ReactNode } from "react";
import { Button, Link, Skeleton } from "@judokisa/ui";
import { data, useSearchParams } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { NotFoundPage } from "../components/ErrorPage";
import { PrivateRecord } from "../components/record/PrivateRecord";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import { myPeoplePath } from "../lib/my-people";
import { accountPath, omatPath, type PageHandle } from "../lib/navigation";
import { recordTab, type CompetitorRecord } from "../lib/record";
import { SessionContext } from "../lib/session";
import type { Route } from "./+types/record";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale, params }) =>
    params["personId"] === undefined
      ? { href: omatPath(locale), name: "omat.title" }
      : { href: myPeoplePath(locale), name: "myPeople.title" },
  listName: () => "privateRecord.title",
};

// Signing in exists only locally until the identity service is deployed, as for /kirjaudu.
export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

export default function RecordPage({ params }: Route.ComponentProps) {
  const t = useTranslations("privateRecord");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const account = context?.session?.account;

  if (context?.restoring) {
    return (
      <Frame>
        <Skeleton label={t("loading")} />
      </Frame>
    );
  }
  if (!account) {
    return (
      <Frame>
        <p>
          {t("signInFirst")} <Link href={accountPath(locale)}>{t("toSignIn")}</Link>
        </p>
      </Frame>
    );
  }
  const personId = params.personId ?? account.person.id;
  return (
    <LoadedRecord
      key={`${account.accountId}/${personId}`}
      personId={personId}
      addressId={params.personId}
      isOwn={personId === account.person.id}
    />
  );
}

const PAGE =
  "mx-auto flex max-w-page flex-col gap-6 px-4 py-6 hyphens-auto wrap-anywhere lg:px-10 lg:py-10";

/** The page before there is a record to show. */
function Frame({ children }: { children: ReactNode }) {
  const t = useTranslations("privateRecord");
  return (
    <div className={PAGE}>
      <title>{t("title")}</title>
      <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
        {t("title")}
      </h1>
      {children}
    </div>
  );
}

function LoadedRecord({
  personId,
  addressId,
  isOwn,
}: {
  personId: string;
  addressId: string | undefined;
  isOwn: boolean;
}) {
  const t = useTranslations("privateRecord");
  const [search] = useSearchParams();
  const call = useAuthorized();
  const [state, setState] = useState<CompetitorRecord | "failed" | "missing" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    call((headers) =>
      browserApi.GET("/persons/{personId}/record", { headers, params: { path: { personId } } }),
    ).then(
      ({ data: record, response }) => {
        if (active) setState(response.status === 404 ? "missing" : (record ?? "failed"));
      },
      () => {
        if (active) setState("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, call, personId]);

  // The same page whoever the person is and whatever the reason (BR-REC-006).
  if (state === "missing") return <NotFoundPage />;
  if (state === null) {
    return (
      <Frame>
        <Skeleton label={t("loading")} />
      </Frame>
    );
  }
  if (state === "failed") {
    return (
      <Frame>
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t("loadFailed")}</p>
          <Button
            variant="secondary"
            onPress={() => {
              setState(null);
              setAttempt(attempt + 1);
            }}
          >
            {t("retry")}
          </Button>
        </div>
      </Frame>
    );
  }
  return (
    <div className={PAGE}>
      <title>{t("title")}</title>
      <PrivateRecord record={state} isOwn={isOwn} tab={recordTab(search)} addressId={addressId} />
    </div>
  );
}
