// Omat, the personal home page (ux-brief.md §3b, design-system.md §5.3): the user's next
// registrations, their upcoming competitions as staff and their account. Signed out, an invitation to sign in. Rendered in
// the browser: everything on it depends on the session, and the server sends the same page to
// everyone.
import { useContext, useEffect, useState } from "react";
import { Card, CardRow, ChevronRight, CompetitionCard, Link, Skeleton } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { EntryBadge } from "../components/my-registrations/EntryBadge";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import { formatDateRange } from "../lib/dates";
import {
  isInForce,
  myRegistrationsPath,
  participantNames,
  type Entry,
} from "../lib/my-registrations";
import { myPeoplePath } from "../lib/my-people";
import { managedCard, myCompetitionsPath } from "../lib/manage";
import { useManagedCardTexts } from "../lib/managed-card-texts";
import { MyTasksContext } from "../lib/my-tasks";
import { accountPath, profilePath, whoCanActPath, type PageHandle } from "../lib/navigation";
import { SessionContext } from "../lib/session";
import type { Route } from "./+types/omat";

export const handle: PageHandle = { section: "personal" };

// Signing in exists only locally until the identity service is deployed, as for /kirjaudu.
export function loader() {
  return { canSignIn: webConfig.environment === "local" };
}

const PAGE =
  "mx-auto flex max-w-page flex-col gap-6 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10";
const HEADING = "font-display text-title font-extrabold text-navy-600 uppercase italic";
const SECTION_HEADING =
  "border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic";

export default function Omat({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("omat");
  const shell = useTranslations("manage.shell");
  const nav = useTranslations("nav");
  const signIn = useTranslations("signIn");
  const locale = useLocale() === "en" ? "en" : "fi";
  const context = useContext(SessionContext);
  const person = context?.session?.account.person;

  if (context?.restoring || !person) {
    return (
      <div className={PAGE}>
        <title>{t("title")}</title>
        <h1 className={HEADING}>{t("title")}</h1>
        {context?.restoring ? (
          <Skeleton label={shell("loadingList")} />
        ) : loaderData.canSignIn ? (
          <>
            <p>{t("signedOut")}</p>
            <section
              aria-labelledby="invitation-heading"
              className="flex max-w-side flex-col gap-4 rounded-sm border-2 border-navy-600 p-5"
            >
              <h2
                id="invitation-heading"
                className="font-display text-card-title font-extrabold text-navy-600 uppercase italic"
              >
                {t("invitationHeading")}
              </h2>
              <p>{t("invitation")}</p>
              <div className="flex flex-wrap gap-3">
                <Link variant="primary" href={accountPath(locale)}>
                  <span className="unskew-control">{signIn("link")}</span>
                </Link>
                <Link variant="button" href={accountPath(locale)}>
                  {nav("createAccount")}
                </Link>
              </div>
            </section>
          </>
        ) : (
          <p>{t("unavailable")}</p>
        )}
      </div>
    );
  }

  return (
    <div className={PAGE}>
      <title>{t("title")}</title>
      <h1 className={HEADING}>{t("greeting", { name: person.firstName })}</h1>
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:gap-10">
        <div className="flex min-w-0 flex-col gap-8 lg:w-3/5">
          <MyRegistrationsBlock key={context.session?.account.accountId} />
          <MyCompetitionsBlock />
        </div>
        <section aria-labelledby="account-heading" className="flex flex-col gap-2 lg:flex-1">
          <h2 id="account-heading" className={SECTION_HEADING}>
            {t("accountHeading")}
          </h2>
          <ul className="-mx-4">
            <li>
              <Link variant="row" href={myPeoplePath(locale)}>
                <span className="min-w-0">
                  <span className="block">{nav("people")}</span>
                  <span className="block text-meta font-regular text-muted">
                    {t("peopleDescription")}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
              </Link>
            </li>
            <li>
              <WhoCanActRow />
            </li>
            <li>
              <Link variant="row" href={profilePath(locale)}>
                <span className="min-w-0">
                  <span className="block">{nav("profile")}</span>
                  <span className="block text-meta font-regular text-muted">
                    {t("profileDescription")}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
              </Link>
            </li>
            <li>
              <Link variant="row" href={accountPath(locale)}>
                <span className="min-w-0">
                  <span className="block">{signIn("account")}</span>
                  <span className="block text-meta font-regular text-muted">
                    {t("accountDescription")}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
              </Link>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}

/**
 * "Kuka voi toimia puolestani" with the number of requests the viewer may decide. No number at
 * zero or when the requests can't be loaded; a screen reader hears the count in words.
 */
function WhoCanActRow() {
  const t = useTranslations("omat");
  const whoCanAct = useTranslations("whoCanAct");
  const locale = useLocale() === "en" ? "en" : "fi";
  const call = useAuthorized();
  const [count, setCount] = useState(0);

  useEffect(() => {
    let active = true;
    call((headers) => browserApi.GET("/me/delegation-requests", { headers })).then(
      ({ data }) => {
        if (active && data) setCount(data.items.length);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [call]);

  return (
    <Link variant="row" href={whoCanActPath(locale)}>
      <span className="min-w-0">
        <span className="block">{whoCanAct("ownTitle")}</span>
        <span className="block text-meta font-regular text-muted">
          {whoCanAct("omatDescription")}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {count > 0 && (
          <>
            <span
              aria-hidden="true"
              className="min-w-7 rounded-full border-2 border-navy-600 px-2 text-center font-bold text-navy-600"
            >
              {count}
            </span>
            <span className="sr-only">{t("pendingDecisions", { count })}</span>
          </>
        )}
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
      </span>
    </Link>
  );
}

/** How many of the next entries in force Omat shows. */
const NEXT_ENTRIES = 3;

function MyRegistrationsBlock() {
  const mine = useTranslations("myRegistrations");
  const locale = useLocale() === "en" ? "en" : "fi";
  const call = useAuthorized();
  const [entries, setEntries] = useState<readonly Entry[] | "failed" | null>(null);

  useEffect(() => {
    let active = true;
    async function read(): Promise<readonly Entry[] | "failed"> {
      const found: Entry[] = [];
      let cursor: string | null = null;
      do {
        const query: { when: "upcoming"; cursor?: string } = {
          when: "upcoming",
          ...(cursor ? { cursor } : {}),
        };
        const { data } = await call((headers) =>
          browserApi.GET("/me/entries", { headers, params: { query } }),
        );
        if (!data) return "failed";
        found.push(...data.items.filter(isInForce));
        cursor = data.nextCursor;
      } while (cursor && found.length < NEXT_ENTRIES);
      return found.slice(0, NEXT_ENTRIES);
    }
    read().then(
      (next) => {
        if (active) setEntries(next);
      },
      () => {
        if (active) setEntries("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [call]);

  return (
    <section aria-labelledby="registrations-heading" className="flex flex-col gap-2">
      <h2 id="registrations-heading" className={SECTION_HEADING}>
        {mine("title")}
      </h2>
      {entries === null ? (
        <Skeleton label={mine("loading")} />
      ) : entries === "failed" ? (
        <p role="alert">{mine("loadFailed")}</p>
      ) : entries.length === 0 ? (
        <p className="py-5 text-muted">{mine("noUpcoming")}</p>
      ) : (
        <Card>
          {entries.map((entry) => (
            <CardRow
              key={entry.id}
              title={participantNames(entry)}
              details={`${entry.competition.name} · ${formatDateRange(
                entry.competition.startsOn,
                entry.competition.endsOn,
                locale,
              )}`}
              badge={<EntryBadge entry={entry} />}
            />
          ))}
        </Card>
      )}
      <p className="pt-2">
        <Link variant="standalone" href={myRegistrationsPath(locale)}>
          {mine("all")}
        </Link>
      </p>
    </section>
  );
}

function MyCompetitionsBlock() {
  const t = useTranslations("omat");
  const shell = useTranslations("manage.shell");
  const locale = useLocale() === "en" ? "en" : "fi";
  const texts = useManagedCardTexts();
  const tasks = useContext(MyTasksContext);

  return (
    <section aria-labelledby="competitions-heading" className="flex flex-col gap-2">
      <h2 id="competitions-heading" className={SECTION_HEADING}>
        {t("competitionsHeading")}
      </h2>
      {tasks.state === "loading" ? (
        <Skeleton label={shell("loadingList")} />
      ) : tasks.state === "failed" ? (
        <p role="alert">{shell("listFailed")}</p>
      ) : tasks.state === "none" || tasks.items.length === 0 ? (
        <p className="py-5 text-muted">{t("noCompetitions")}</p>
      ) : (
        <ul className="divide-y divide-line border-b border-line">
          {tasks.items.map((item) => (
            <li key={item.summary.id}>
              <CompetitionCard {...managedCard(item.summary, locale, texts, item, false)} />
            </li>
          ))}
        </ul>
      )}
      {tasks.manages && (
        <p className="pt-2">
          <Link variant="standalone" href={myCompetitionsPath(locale)}>
            {t("allCompetitions")}
          </Link>
        </p>
      )}
    </section>
  );
}
