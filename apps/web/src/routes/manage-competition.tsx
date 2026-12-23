// The management pages of one competition (F8): its header and tabs. The competition
// and its ETag are read here and shared with the tabs (lib/managed-competition.ts).
import { useCallback, useContext, useEffect, useState } from "react";
import { Button, Link, Skeleton, StatusBadge, TabNav } from "@judokisa/ui";
import { Outlet, data, useMatches } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../i18n/locale";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import { formatDateRange } from "../lib/dates";
import {
  MANAGE_TABS,
  STATUS_TONE,
  entryRightsFrom,
  manageCompetitionPath,
  myCompetitionsPath,
  readStaff,
  type ManageTab,
  type ManagedCompetition,
} from "../lib/manage";
import type { ManagedCompetitionContext } from "../lib/managed-competition";
import { SessionContext } from "../lib/session";
import type { PageHandle } from "../lib/navigation";
import type { StaffMember } from "../lib/staff";
import type { Route } from "./+types/manage-competition";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale }) => myCompetitionsPath(locale),
};

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

export default function ManageCompetition({ params }: Route.ComponentProps) {
  const t = useTranslations("manage.shell");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const signedIn = context?.session?.account.accountId;

  if (!context?.restoring && signedIn) {
    const id = params.competitionId;
    return <Competition key={`${signedIn}/${id}`} id={id} />;
  }
  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-10 lg:px-10">
      <title>{t("heading")}</title>
      {context?.restoring ? (
        <Skeleton label={t("loading")} />
      ) : (
        <p>
          {t("signInFirst")} <Link href={pathInLocale("/kirjaudu", locale)}>{t("toSignIn")}</Link>
        </p>
      )}
    </div>
  );
}

type State = { competition: ManagedCompetition; etag: string } | "loading" | "denied" | "failed";

function Competition({ id }: { id: string }) {
  const t = useTranslations("manage.shell");
  const locale = useLocale();
  const call = useAuthorized();
  const [state, setState] = useState<State>("loading");
  const entries = useEntryRights(id);

  const read = useCallback(async (): Promise<State> => {
    try {
      const { data: competition, response } = await call((headers) =>
        browserApi.GET("/manage/competitions/{competitionId}", {
          headers,
          params: { path: { competitionId: id } },
        }),
      );
      // Not the caller's to manage, or not there: the API says 404 for both (BR-CMP-001).
      // A malformed identifier in the address is not a competition either.
      if (response.status === 404 || response.status === 400) return "denied";
      const etag = response.headers.get("ETag");
      return competition && etag ? { competition, etag } : "failed";
    } catch {
      return "failed";
    }
  }, [call, id]);

  useEffect(() => {
    let active = true;
    void read().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [read]);

  const reload = useCallback(async () => {
    setState(await read());
  }, [read]);
  const apply = useCallback((competition: ManagedCompetition, etag: string) => {
    setState({ competition, etag });
  }, []);

  if (typeof state === "string") {
    return (
      <div className="mx-auto flex max-w-page flex-col items-start gap-4 px-4 py-10 lg:px-10">
        <title>{t("heading")}</title>
        {state === "loading" ? (
          <div className="self-stretch">
            <Skeleton label={t("loading")} />
          </div>
        ) : state === "denied" ? (
          <>
            <h1 className="font-display text-section font-extrabold text-navy-600 uppercase italic">
              {t("notManaged")}
            </h1>
            <Link href={myCompetitionsPath(locale)}>{t("toMyCompetitions")}</Link>
          </>
        ) : (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p>{t("loadFailed")}</p>
            <Button
              variant="secondary"
              onPress={() => {
                setState("loading");
                void reload();
              }}
            >
              {t("retry")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  const outlet: ManagedCompetitionContext = {
    ...state,
    apply,
    reload,
    entryRights: entries.rights,
    retryEntryRights: entries.retry,
  };
  return (
    <>
      <Header competition={state.competition} />
      <Tabs id={id} showsEntries={entries.showsTab} />
      <Outlet context={outlet} />
    </>
  );
}

/** From the account's roles and the competition's staff list (BR-REG-101). */
function useEntryRights(id: string) {
  const account = useContext(SessionContext)?.session?.account;
  const call = useAuthorized();
  const [staff, setStaff] = useState<readonly StaffMember[] | "failed" | null>(null);
  const [retries, setRetries] = useState(0);

  useEffect(() => {
    let active = true;
    void readStaff(() =>
      call((headers) =>
        browserApi.GET("/competitions/{competitionId}/staff", {
          headers,
          params: { path: { competitionId: id } },
        }),
      ),
    ).then((next) => {
      if (active) setStaff(next);
    });
    return () => {
      active = false;
    };
  }, [call, id, retries]);

  const retry = useCallback(() => {
    setStaff(null);
    setRetries((count) => count + 1);
  }, []);

  const rights = entryRightsFrom(account, staff);
  // A failed read keeps the tab, also while it is tried again: the tab says what happened.
  const showsTab = rights === null ? retries > 0 : rights !== "none";
  return { rights, retry, showsTab };
}

function Header({ competition }: { competition: ManagedCompetition }) {
  const t = useTranslations("manage.shell");
  const calendar = useTranslations("calendar");
  const locale = useLocale();
  const place = [competition.venueName, competition.city].filter(Boolean).join(", ");
  const label = [calendar(`levels.${competition.level}` as "levels.Muu"), competition.city]
    .filter(Boolean)
    .join(" · ");

  return (
    <div data-surface="navy" className="bg-navy-600 text-on-navy">
      <title>{competition.name}</title>
      <div className="mx-auto flex max-w-page flex-col gap-2 px-4 pt-5 pb-6 lg:gap-3 lg:px-10 lg:pt-6 lg:pb-8">
        <nav aria-label={t("breadcrumbLabel")} className="text-meta">
          <ol className="flex flex-wrap gap-2">
            <li>
              <Link variant="onNavy" href={myCompetitionsPath(locale)}>
                {t("heading")}
              </Link>
              <span aria-hidden="true" className="pl-2 text-on-navy-muted">
                /
              </span>
            </li>
            <li aria-current="page" className="min-w-0 text-on-navy-muted wrap-anywhere">
              {competition.name}
            </li>
          </ol>
        </nav>
        <p className="text-label font-extrabold tracking-wide text-sky-300 uppercase">{label}</p>
        <h1 className="font-display text-title font-extrabold hyphens-auto italic wrap-anywhere lg:uppercase">
          {competition.name}
        </h1>
        <div className="flex flex-col items-start gap-2 lg:flex-row lg:items-center lg:gap-4">
          <p>
            {[formatDateRange(competition.startsOn, competition.endsOn, locale), place]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <StatusBadge tone={STATUS_TONE[competition.status]} variant="chip">
            {t(`status.${competition.status}`)}
          </StatusBadge>
        </div>
      </div>
    </div>
  );
}

function Tabs({ id, showsEntries }: { id: string; showsEntries: boolean }) {
  const t = useTranslations("manage.shell");
  const locale = useLocale();
  const current =
    useMatches()
      .map((match) => (match.handle as { manageTab?: ManageTab } | undefined)?.manageTab)
      .find(Boolean) ?? "settings";
  return (
    <TabNav
      label={t("tabsLabel")}
      overflow="scroll"
      items={MANAGE_TABS.filter((tab) => tab !== "competitors" || showsEntries).map((tab) => ({
        href: manageCompetitionPath(id, locale, tab),
        label: t(`tabs.${tab}`),
        current: tab === current,
      }))}
    />
  );
}
