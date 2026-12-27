// Omat, the personal home page (ux-brief.md §3b, design-system.md §5.3), in four groups: the
// user's next registrations, their tasks as staff, the persons they act for and their account
// (BR-UI-015). Signed out, an invitation to sign in. Rendered in the browser: everything on it
// depends on the session, and the server sends the same page to everyone.
import { useContext, useEffect, useRef, useState } from "react";
import { Avatar, Card, CardRow, CompetitionCard, Link, Skeleton } from "@judokisa/ui";
import { useLocation, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { NewCompetitionLink } from "../components/NewCompetitionLink";
import { EntryBadge } from "../components/my-registrations/EntryBadge";
import { PeopleBlock } from "../components/omat/PeopleBlock";
import { OmatRow, SECTION_HEADING } from "../components/omat/parts";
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
import { managedCard, mayCreate, myCompetitionsPath } from "../lib/manage";
import { useManagedCardTexts } from "../lib/managed-card-texts";
import { MyTasksContext } from "../lib/my-tasks";
import { accountPath, profilePath, recordPath, type PageHandle } from "../lib/navigation";
import type { Person } from "../lib/profile";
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

export default function Omat({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("omat");
  const shell = useTranslations("manage.shell");
  const nav = useTranslations("nav");
  const signIn = useTranslations("signIn");
  const locale = useLocale() === "en" ? "en" : "fi";
  const context = useContext(SessionContext);
  const state: unknown = useLocation().state;
  const person = context?.session?.account.person;
  const accountId = context?.session?.account.accountId;
  // On a phone Tehtävät is above Henkilöt and Tili: they wait until it is known whether it is
  // there and how tall it is, so that no row moves under the user's finger. Once shown, they stay.
  const tasks = useContext(MyTasksContext);
  const [settledFor, setSettledFor] = useState<string>();
  if (accountId && tasks.state !== "loading" && settledFor !== accountId) setSettledFor(accountId);
  const waiting = settledFor !== accountId;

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
      <Greeting
        key={accountId}
        personId={person.id}
        firstName={person.firstName}
        lastName={person.lastName}
        focus={state === "mock-sign-in"}
      />
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:gap-10">
        <div className="flex min-w-0 flex-col gap-8 lg:w-3/5">
          <MyRegistrationsBlock key={context.session?.account.accountId} />
          <TasksBlock />
        </div>
        <div className={`min-w-0 flex-col gap-8 lg:flex lg:flex-1 ${waiting ? "hidden" : "flex"}`}>
          <PeopleBlock key={context.session?.account.accountId} />
          <AccountBlock />
        </div>
      </div>
    </div>
  );
}

function Greeting({
  personId,
  firstName,
  lastName,
  focus,
}: {
  personId: string;
  firstName: string;
  lastName: string;
  focus: boolean;
}) {
  const t = useTranslations("omat");
  const call = useAuthorized();
  const heading = useRef<HTMLHeadingElement>(null);
  const [picture, setPicture] = useState<Pick<Person, "avatar" | "avatarBelt">>();

  // Focus moves here once, after sign-in. The mark is then taken out of the history entry, so that
  // a reload or a later Back doesn't move it again.
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!focus) return;
    heading.current?.focus();
    void navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: null, preventScrollReset: true },
    );
  }, [focus, location, navigate]);

  useEffect(() => {
    let active = true;
    call((headers) =>
      browserApi.GET("/persons/{personId}", { headers, params: { path: { personId } } }),
    ).then(
      ({ data }) => {
        if (active && data) setPicture({ avatar: data.avatar, avatarBelt: data.avatarBelt });
      },
      () => {
        // The greeting uses initials if the profile could not be read.
      },
    );
    return () => {
      active = false;
    };
  }, [call, personId]);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Avatar name={`${firstName} ${lastName}`} tone="solid" size="lg" {...picture} />
      <h1 className={`min-w-0 ${HEADING}`} ref={heading} tabIndex={-1}>
        {t("greeting", { name: firstName })}
      </h1>
    </div>
  );
}

/** How many of the next entries in force Omat shows. */
const NEXT_ENTRIES = 3;

function MyRegistrationsBlock() {
  const t = useTranslations("omat");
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
        {t("registrationsHeading")}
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

/**
 * "Tehtävät": left out for someone who manages nothing and may not create a competition. "Ei
 * tulevia tehtäviä." only when there is nothing to list: never while the list loads or after it
 * failed. A creator gets the create link once the list is no longer loading.
 */
function TasksBlock() {
  const t = useTranslations("omat");
  const shell = useTranslations("manage.shell");
  const locale = useLocale() === "en" ? "en" : "fi";
  const texts = useManagedCardTexts();
  const tasks = useContext(MyTasksContext);
  const account = useContext(SessionContext)?.session?.account;
  const canCreate = account?.accountState === "active" && mayCreate(account.roles);

  if (tasks.state === "none" && !canCreate) return null;

  return (
    <section aria-labelledby="tasks-heading" className="flex flex-col gap-2">
      <h2 id="tasks-heading" className={SECTION_HEADING}>
        {t("tasksHeading")}
      </h2>
      {tasks.state === "loading" ? (
        <Skeleton label={shell("loadingList")} />
      ) : tasks.state === "failed" ? (
        <p role="alert">{shell("listFailed")}</p>
      ) : tasks.state === "none" || tasks.items.length === 0 ? (
        <p className="py-5 text-muted">{t("noTasks")}</p>
      ) : (
        <ul className="divide-y divide-line border-b border-line">
          {tasks.items.map((item) => (
            <li key={item.summary.id}>
              <CompetitionCard {...managedCard(item.summary, locale, texts, item, false)} />
            </li>
          ))}
        </ul>
      )}
      {canCreate && tasks.state !== "loading" && <NewCompetitionLink />}
      {tasks.manages && (
        <p className="pt-2">
          <Link variant="standalone" href={myCompetitionsPath(locale)}>
            {t("allTasks")}
          </Link>
        </p>
      )}
    </section>
  );
}

function AccountBlock() {
  const t = useTranslations("omat");
  const locale = useLocale() === "en" ? "en" : "fi";

  return (
    <section aria-labelledby="account-heading" className="flex flex-col gap-2">
      <h2 id="account-heading" className={SECTION_HEADING}>
        {t("accountHeading")}
      </h2>
      <ul className="-mx-4">
        <li>
          <OmatRow
            href={profilePath(locale)}
            title={t("profile")}
            description={t("profileDescription")}
          />
        </li>
        <li>
          <OmatRow
            href={recordPath(locale)}
            title={t("record")}
            description={t("recordDescription")}
          />
        </li>
        <li>
          <OmatRow
            href={accountPath(locale)}
            title={t("signInDetails")}
            description={t("accountDescription")}
          />
        </li>
      </ul>
    </section>
  );
}
