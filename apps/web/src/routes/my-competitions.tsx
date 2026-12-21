// My competitions (F8-my-competitions; features/competitions.md §5 "Manage: my competitions"):
// the competitions the user may manage, drafts included, with their state and, on a draft, how
// many publish requirements are missing.
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Button, CompetitionCard, Link, Search, Select, Skeleton, TextField } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../i18n/locale";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import {
  managedCard,
  mayCreate,
  myCompetitionsPath,
  type CompetitionStatus,
  type ManagedCardTexts,
  type ManagedSummary,
  type StaffRole,
} from "../lib/manage";
import { SessionContext } from "../lib/session";

// Signing in exists only locally until the identity service is deployed, as for /kirjaudu.
export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

const STATUSES: CompetitionStatus[] = ["draft", "published", "cancelled", "completed"];

interface Extras {
  roles: StaffRole[];
  missing: number;
}
type Kind = "upcoming" | "past";
interface Page {
  items: ManagedSummary[];
  next: string | null;
}
type Lists = Record<Kind, Page>;
type Filters = { status: CompetitionStatus | ""; q: string };

/** A page of the list at a time, and a few requests at a time for the cards' details. */
const PAGE_SIZE = 20;
const DETAIL_REQUESTS = 4;

export default function MyCompetitions() {
  const t = useTranslations("manage.shell");
  const context = useContext(SessionContext);
  const signedIn = context?.session?.account.accountId;
  const creates = mayCreate(context?.session?.account.roles ?? []).kv;
  const create = useTranslations("manage.create");
  const locale = useLocale();

  return (
    <div className="mx-auto flex max-w-page flex-col gap-6 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{t("heading")}</title>
      <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
        {t("heading")}
      </h1>
      {creates && (
        <p>
          <Link variant="button" href={`${myCompetitionsPath(locale)}/uusi`}>
            {create("heading")}
          </Link>
        </p>
      )}
      {context?.restoring ? (
        <Skeleton label={t("loadingList")} />
      ) : !signedIn ? (
        <p>
          {t("signInFirst")} <Link href={pathInLocale("/kirjaudu", locale)}>{t("toSignIn")}</Link>
        </p>
      ) : (
        <CompetitionLists key={signedIn} accountId={signedIn} />
      )}
    </div>
  );
}

function CompetitionLists({ accountId }: { accountId: string }) {
  const t = useTranslations("manage.shell");
  const call = useAuthorized();
  const [filters, setFilters] = useState<Filters>({ status: "", q: "" });
  const [query, setQuery] = useState("");
  // null while loading; "none" when the user manages nothing (Q101: the API answers 404).
  const [lists, setLists] = useState<Lists | "none" | "failed" | null>(null);
  const [extras, setExtras] = useState<Record<string, Extras>>({});
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState<Kind | null>(null);
  // The list being read from its first page: "show more" waits for it (the old list is still
  // on screen meanwhile).
  const [refreshing, setRefreshing] = useState(false);
  const [moreFailed, setMoreFailed] = useState<Kind | null>(null);
  const asked = useRef(new Set<string>());
  // Counts the loads from the first page: a "show more" that finishes after the filters changed
  // belongs to an older one and is dropped.
  const generation = useRef(0);

  const list = useCallback(
    async (when: Kind, cursor?: string): Promise<Page | "none"> => {
      const { data: page, response } = await call((headers) =>
        browserApi.GET("/manage/competitions", {
          headers,
          params: {
            query: {
              when,
              limit: PAGE_SIZE,
              ...(filters.status ? { status: filters.status } : {}),
              ...(filters.q ? { q: filters.q } : {}),
              ...(cursor ? { cursor } : {}),
            },
          },
        }),
      );
      if (response.status === 404) return "none";
      if (!page) throw new Error("Cannot list competitions");
      return { items: page.items, next: page.nextCursor ?? null };
    },
    [call, filters],
  );

  useEffect(() => {
    let active = true;
    generation.current += 1;
    asked.current = new Set();
    setMore(null);
    setMoreFailed(null);
    setRefreshing(true);
    Promise.all([list("upcoming"), list("past")]).then(
      ([upcoming, past]) => {
        if (!active) return;
        setRefreshing(false);
        setExtras({});
        setLists(upcoming === "none" || past === "none" ? "none" : { upcoming, past });
      },
      () => {
        if (active) {
          setRefreshing(false);
          setLists("failed");
        }
      },
    );
    return () => {
      active = false;
    };
  }, [accountId, attempt, list]);

  // The list has neither the user's roles nor the checklist, so each card asks for them, a few
  // at a time. A card without them is still shown.
  useEffect(() => {
    if (!lists || typeof lists === "string") return;
    const waiting = [...lists.upcoming.items, ...lists.past.items].filter(
      (item) => !asked.current.has(item.id),
    );
    waiting.forEach((item) => asked.current.add(item.id));

    async function details(item: ManagedSummary): Promise<void> {
      const params = { path: { competitionId: item.id } };
      try {
        const [staff, detail] = await Promise.all([
          call((headers) =>
            browserApi.GET("/competitions/{competitionId}/staff", { headers, params }),
          ),
          item.status === "draft"
            ? call((headers) =>
                browserApi.GET("/manage/competitions/{competitionId}", { headers, params }),
              )
            : null,
        ]);
        const found: Extras = {
          roles: (staff.data?.items ?? [])
            .filter((member) => member.accountId === accountId)
            .map((member) => member.role),
          missing: detail?.data?.setupChecklist.length ?? 0,
        };
        setExtras((current) => ({ ...current, [item.id]: found }));
      } catch {
        // The card stays as it is.
      }
    }

    async function worker() {
      for (let item = waiting.shift(); item; item = waiting.shift()) await details(item);
    }
    for (let i = 0; i < DETAIL_REQUESTS; i++) void worker();
  }, [lists, accountId, call]);

  async function loadMore(kind: Kind) {
    if (!lists || typeof lists === "string" || !lists[kind].next || more || refreshing) return;
    const mine = generation.current;
    setMore(kind);
    setMoreFailed(null);
    try {
      const page = await list(kind, lists[kind].next);
      if (mine !== generation.current || page === "none") return;
      setLists((current) =>
        current && typeof current !== "string"
          ? {
              ...current,
              [kind]: { items: [...current[kind].items, ...page.items], next: page.next },
            }
          : current,
      );
    } catch {
      // The cards already shown stay; the failure is said next to the button.
      if (mine === generation.current) setMoreFailed(kind);
    } finally {
      if (mine === generation.current) setMore(null);
    }
  }

  if (lists === null) return <Skeleton label={t("loadingList")} />;
  if (lists === "none") return <p>{t("none")}</p>;
  if (lists === "failed") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{t("listFailed")}</p>
        <Button
          variant="secondary"
          onPress={() => {
            setLists(null);
            setAttempt(attempt + 1);
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }
  const filtered = Boolean(filters.status || filters.q);

  return (
    <div className="flex flex-col gap-6 lg:w-3/5">
      <p className="text-muted">{t("intro")}</p>
      <form
        role="search"
        aria-label={t("filtersLabel")}
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ ...filters, q: query.trim() });
        }}
      >
        <Select
          label={t("statusFilter")}
          name="status"
          value={filters.status}
          onChange={(status) => {
            setFilters({ status: status as Filters["status"], q: query.trim() });
          }}
          options={[
            { value: "", label: t("allStatuses") },
            ...STATUSES.map((status) => ({ value: status, label: t(`status.${status}`) })),
          ]}
        />
        <TextField
          label={t("search")}
          name="q"
          type="search"
          icon={Search}
          placeholder={t("searchPlaceholder")}
          maxLength={100}
          value={query}
          onChange={setQuery}
        />
      </form>
      <p role="status" className="sr-only">
        {t(lists.upcoming.next || lists.past.next ? "resultCountMore" : "resultCount", {
          count: lists.upcoming.items.length + lists.past.items.length,
        })}
      </p>
      <CardList
        id="upcoming"
        heading={t("upcoming")}
        page={lists.upcoming}
        extras={extras}
        empty={filtered ? t("noMatches") : t("noUpcoming")}
        past={false}
        isLoadingMore={more === "upcoming" || refreshing}
        moreFailed={moreFailed === "upcoming"}
        onMore={() => {
          void loadMore("upcoming");
        }}
      />
      <CardList
        id="past"
        heading={t("past")}
        page={lists.past}
        extras={extras}
        empty={filtered ? t("noMatches") : t("noPast")}
        past
        isLoadingMore={more === "past" || refreshing}
        moreFailed={moreFailed === "past"}
        onMore={() => {
          void loadMore("past");
        }}
      />
    </div>
  );
}

function CardList({
  id,
  heading,
  page,
  extras,
  empty,
  past,
  isLoadingMore,
  moreFailed,
  onMore,
}: {
  id: string;
  heading: string;
  page: Page;
  extras: Record<string, Extras>;
  empty: string;
  past: boolean;
  isLoadingMore: boolean;
  moreFailed: boolean;
  onMore: () => void;
}) {
  const cards = page.items;
  const t = useTranslations("manage.shell");
  const calendar = useTranslations("calendar");
  const locale = useLocale();
  const texts: ManagedCardTexts = {
    month: (number) => calendar(`months.${String(number)}` as "months.1"),
    level: (code) => calendar(`levels.${code}` as "levels.Muu"),
    status: (status) => t(`status.${status}`),
    role: (role) => t(`roles.${role}`),
    missing: (count) => t("missing", { count }),
  };
  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-3 border-b-2 border-navy-600 pb-2">
        <h2
          id={`${id}-heading`}
          className="font-display text-section font-extrabold text-navy-600 uppercase italic"
        >
          {heading}
        </h2>
        <p className="text-meta text-muted">
          {t(page.next ? "countMore" : "count", { count: cards.length })}
        </p>
      </div>
      {cards.length === 0 ? (
        <p className="py-5 text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line border-b border-line">
          {cards.map((item) => (
            <li key={item.id}>
              <CompetitionCard {...managedCard(item, locale, texts, extras[item.id] ?? {}, past)} />
            </li>
          ))}
        </ul>
      )}
      {page.next && (
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="secondary" isDisabled={isLoadingMore} onPress={onMore}>
            {t("more")}
          </Button>
          {moreFailed && (
            <p role="alert" className="text-error-fg">
              {t("moreFailed")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
