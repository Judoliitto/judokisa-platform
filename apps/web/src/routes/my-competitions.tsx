// My competitions (F8-my-competitions; features/competitions.md §5 "Manage: my competitions"):
// the competitions the user may manage, drafts included, with their state and, on a draft, how
// many publish requirements are missing.
import { useContext, useEffect, useState } from "react";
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

interface Card {
  item: ManagedSummary;
  roles: StaffRole[];
  missing: number;
}
type Lists = { upcoming: Card[]; past: Card[] };
type Filters = { status: CompetitionStatus | ""; q: string };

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
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function list(when: "upcoming" | "past"): Promise<ManagedSummary[] | "none"> {
      const items: ManagedSummary[] = [];
      let cursor: string | undefined;
      do {
        const { data: page, response } = await call((headers) =>
          browserApi.GET("/manage/competitions", {
            headers,
            params: {
              query: {
                when,
                ...(filters.status ? { status: filters.status } : {}),
                ...(filters.q ? { q: filters.q } : {}),
                ...(cursor ? { cursor } : {}),
              },
            },
          }),
        );
        if (response.status === 404) return "none";
        if (!page) throw new Error("Cannot list competitions");
        items.push(...page.items);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return items;
    }

    // The list has neither the user's roles nor the checklist, so each card asks for them.
    // A card without them is still shown.
    async function card(item: ManagedSummary): Promise<Card> {
      const params = { path: { competitionId: item.id } };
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
      return {
        item,
        roles: (staff.data?.items ?? [])
          .filter((member) => member.accountId === accountId)
          .map((member) => member.role),
        missing: detail?.data?.setupChecklist.length ?? 0,
      };
    }

    async function load() {
      const [upcoming, past] = await Promise.all([list("upcoming"), list("past")]);
      if (upcoming === "none" || past === "none") return "none" as const;
      return {
        upcoming: await Promise.all(upcoming.map(card)),
        past: await Promise.all(past.map(card)),
      };
    }

    load().then(
      (next) => {
        if (active) setLists(next);
      },
      () => {
        if (active) setLists("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [accountId, attempt, call, filters]);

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
        {t("resultCount", { count: lists.upcoming.length + lists.past.length })}
      </p>
      <CardList
        id="upcoming"
        heading={t("upcoming")}
        cards={lists.upcoming}
        empty={filtered ? t("noMatches") : t("noUpcoming")}
        past={false}
      />
      <CardList
        id="past"
        heading={t("past")}
        cards={lists.past}
        empty={filtered ? t("noMatches") : t("noPast")}
        past
      />
    </div>
  );
}

function CardList({
  id,
  heading,
  cards,
  empty,
  past,
}: {
  id: string;
  heading: string;
  cards: Card[];
  empty: string;
  past: boolean;
}) {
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
        <p className="text-meta text-muted">{t("count", { count: cards.length })}</p>
      </div>
      {cards.length === 0 ? (
        <p className="py-5 text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line border-b border-line">
          {cards.map(({ item, roles, missing }) => (
            <li key={item.id}>
              <CompetitionCard {...managedCard(item, locale, texts, { roles, missing }, past)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
