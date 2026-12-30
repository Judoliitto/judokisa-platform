import {
  ChevronRight,
  ChipNav,
  ClassCard,
  FoundList,
  Link,
  MedalTable,
  PlacementList,
  Search,
  TextField,
  ViewNav,
} from "@judokisa/ui";
import type { components } from "@judokisa/api-client";
import type { FoundRow, NameView } from "@judokisa/ui";
import { useState, type ReactNode } from "react";
import { data, useSearchParams } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { LinkPreview } from "../components/LinkPreview";
import { pathInLocale } from "../i18n/locale";
import { serverApi } from "../lib/api.server";
import { useViewKey } from "../lib/came-from";
import { competitionPath, inLocale } from "../lib/competition";
import { competitionBack, type PageHandle } from "../lib/navigation";
import {
  ALL,
  CATEGORY_PARAM,
  MEDALS,
  VIEW_PARAM,
  categoryGroups,
  classTitle,
  isSearch,
  medalPlacements,
  searchResults,
  selectedGroup,
  type CategoryGroup,
  type Found,
  type ListedClass,
  type SearchResults,
} from "../lib/results-tab";
import type { Route } from "./+types/competition-results";

// A competition's Tulokset tab (features/results-interface.md §5, AC-RES-001, AC-RES-002): the
// classes, all of them or one category at a time, each with places 1–3, and a search over names, clubs
// and classes; or the medal table by club (AC-RES-023). The view and the chosen category are in the
// address; what is typed never is (BR-REC-011). A child
// of the competition page layout. Server-rendered from the public API, the same for every visitor
// of an address.

export const handle: PageHandle & { tab: "results" } = {
  tab: "results",
  back: competitionBack,
  listName: () => "competitionResults.heading",
};

export async function loader({ params, request }: Route.LoaderArgs) {
  const competition = await serverApi.GET("/competitions/{competitionKey}", {
    params: { path: { competitionKey: params.slug } },
  });
  if (competition.response.status === 404) throw data(null, { status: 404 });
  if (!competition.data) {
    throw new Error(`getCompetition answered ${String(competition.response.status)}`);
  }
  // No results, or a cancelled competition: no tab and no page (BR-RES-001).
  if (!competition.data.tabs.includes("results")) throw data(null, { status: 404 });
  const results = await serverApi.GET("/competitions/{competitionId}/results", {
    params: { path: { competitionId: competition.data.id } },
  });
  if (results.response.status === 404) throw data(null, { status: 404 });
  if (!results.data) {
    throw new Error(`listCompetitionResults answered ${String(results.response.status)}`);
  }
  const { id, name, slug } = competition.data;
  let clubs: components["schemas"]["ClubMedals"][] | null = null;
  if (new URL(request.url).searchParams.get(VIEW_PARAM) === MEDALS) {
    const medals = await serverApi.GET("/competitions/{competitionId}/club-medals", {
      params: { path: { competitionId: id } },
    });
    if (medals.response.status === 404) throw data(null, { status: 404 });
    if (!medals.data) {
      throw new Error(`getClubMedals answered ${String(medals.response.status)}`);
    }
    clubs = medals.data.clubs;
  }
  return { name, slug, classes: results.data.classes, clubs };
}

/** The texts typed in this tab, by history entry, so that Back to it keeps its search. */
const typed = new Map<string, string>();

export default function CompetitionResults({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("competitionResults");
  const { name, classes, clubs } = loaderData;
  const locale = useLocale() === "en" ? "en" : "fi";
  const competitorCount = classes.reduce((sum, one) => sum + one.competitorCount, 0);
  const isFinal = classes.every((one) => one.status === "finished");

  return (
    <div className="mx-auto flex w-full max-w-page flex-col gap-6 px-4 py-6 lg:flex-row lg:flex-wrap lg:items-end lg:px-10 lg:py-8">
      <LinkPreview title={t("title", { name })} description={t("description", { name })} />
      {/* The competition's name is the h1 of the page layout (routes/competition.tsx). */}
      <p className="w-full text-meta font-semibold text-muted">
        {(clubs
          ? [isFinal ? t("final") : t("heading"), t("clubCount", { count: clubs.length })]
          : [
              isFinal ? t("final") : t("heading"),
              t("classCount", { count: classes.length }),
              t("competitorCount", { count: competitorCount }),
            ]
        ).join(" · ")}
      </p>
      <ViewNav
        label={t("views")}
        items={[
          {
            href: competitionPath(loaderData.slug, locale, "/tulokset"),
            label: t("classesView"),
            current: !clubs,
          },
          {
            href: competitionPath(loaderData.slug, locale, `/tulokset?${VIEW_PARAM}=${MEDALS}`),
            label: t("medalsView"),
            current: clubs !== null,
          },
        ]}
      />
      {/* From lg the search is on the same row as the view switch; the rest takes whole rows. */}
      {clubs ? <MedalView clubs={clubs} /> : <ClassesView {...loaderData} />}
    </div>
  );
}

/** The classes of the competition, or what a search finds in them. */
function ClassesView({ slug, classes }: ViewProps) {
  const t = useTranslations("competitionResults");
  const key = useViewKey();
  const [query, setQuery] = useState(() => typed.get(key) ?? "");
  const found = isSearch(query) ? searchResults(classes, query.trim(), t("openWeight")) : null;
  const hasHits =
    found !== null && found.competitors.length + found.clubs.length + found.classes.length > 0;

  return (
    <>
      <div role="search" className="flex flex-col md:max-w-dialog lg:flex-1">
        <TextField
          label={t("search")}
          type="search"
          icon={Search}
          autoComplete="off"
          value={query}
          onChange={(value) => {
            typed.set(key, value);
            setQuery(value);
          }}
        />
      </div>
      {/* Read out as the results change. Always in the page: a live region that is added already
          filled may not be announced. */}
      <p role="status" className="sr-only">
        {found === null
          ? ""
          : hasHits
            ? t("summary", {
                competitors: found.competitors.length,
                clubs: found.clubs.length,
                classes: found.classes.length,
              })
            : t("noHits", { query: query.trim() })}
      </p>
      <div className="flex w-full flex-col gap-6">
        {found ? (
          <SearchView slug={slug} found={found} hasHits={hasHits} query={query.trim()} />
        ) : (
          <BrowseView slug={slug} classes={classes} />
        )}
      </div>
    </>
  );
}

function MedalView({ clubs }: { clubs: readonly components["schemas"]["ClubMedals"][] }) {
  const t = useTranslations("competitionResults");
  return (
    <Group id="club-medals" title={t("medalsView")}>
      {clubs.length === 0 ? (
        <p className="text-muted">{t("noMedals")}</p>
      ) : (
        <>
          <p className="text-meta text-muted">{t("medalOrder")}</p>
          <MedalTable
            rows={clubs}
            labels={{
              caption: t("medalCaption"),
              rank: t("rank"),
              club: t("club"),
              total: t("total"),
              totalShort: t("totalShort"),
              place: (position) => t("place", { position }),
            }}
          />
        </>
      )}
    </Group>
  );
}

type ViewProps = { slug: string; classes: readonly ListedClass[] };

/** What names and links a class's competitors need. */
function useClassView(slug: string) {
  const t = useTranslations("competitionResults");
  const locale = useLocale() === "en" ? "en" : "fi";
  const labels = {
    unnamed: t("unnamed"),
    place: (position: number) => t("place", { position }),
  };
  return {
    view: (listed: ListedClass): NameView & { labels: typeof labels } => ({
      competitors: listed.competitors,
      labels,
      competitorHref: (id) => pathInLocale(`/kilpailijat/${id}`, locale),
    }),
    href: (listed: ListedClass) => competitionPath(slug, locale, `/tulokset/${listed.key}`),
    title: (listed: ListedClass) => classTitle(listed, t("openWeight")),
    place: labels.place,
  };
}

function BrowseView({ slug, classes }: ViewProps) {
  const t = useTranslations("competitionResults");
  const locale = useLocale() === "en" ? "en" : "fi";
  const [params] = useSearchParams();
  const groups = categoryGroups(classes);
  const selected = selectedGroup(groups, params.get(CATEGORY_PARAM));
  const shown = selected === ALL ? groups : groups.filter((group) => group.key === selected);
  const next =
    selected === ALL ? undefined : groups[groups.findIndex((g) => g.key === selected) + 1];
  const href = (value: string) =>
    competitionPath(
      slug,
      locale,
      `/tulokset?${new URLSearchParams({ [CATEGORY_PARAM]: value }).toString()}`,
    );
  const code = (group: CategoryGroup) => group.category?.code ?? t("other");
  const categoryName = (group: CategoryGroup) =>
    group.category ? inLocale(group.category.name, locale) : null;
  const heading = (group: CategoryGroup) => {
    const own = categoryName(group);
    if (!own) return t("otherHeading");
    return (
      <>
        {code(group)} · <span lang={own.finnishOnly ? "fi" : undefined}>{own.text}</span>
      </>
    );
  };

  return (
    <>
      <ChipNav
        label={t("categories")}
        items={[
          { href: href(ALL), label: t("all"), current: selected === ALL },
          ...groups.map((group) => {
            const own = categoryName(group);
            return {
              href: href(group.key),
              label: code(group),
              count: group.classes.length,
              ...(own && { nameBefore: `${own.text}, ` }),
              countUnit: ` ${t("classUnit", { count: group.classes.length })}`,
              current: group.key === selected,
            };
          }),
        ]}
      />
      {shown.map((group) => (
        <Group key={group.key} id={`sarja-${group.key}`} title={heading(group)}>
          <ClassCards slug={slug} classes={group.classes} headingLevel={3} />
        </Group>
      ))}
      {next && (
        <p>
          <Link variant="action" href={href(next.key)}>
            {next.category
              ? t("nextCategory", {
                  category: `${next.category.code} · ${inLocale(next.category.name, locale).text}`,
                })
              : t("nextOther")}
            <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
          </Link>
        </p>
      )}
    </>
  );
}

function ClassCards({ slug, classes, headingLevel }: ViewProps & { headingLevel: 2 | 3 }) {
  const t = useTranslations("competitionResults");
  const { view, href, title } = useClassView(slug);
  return (
    <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {classes.map((listed) => (
        <li key={listed.key} className="min-w-0">
          <ClassCard
            title={title(listed)}
            href={href(listed)}
            details={t("competitorCount", { count: listed.competitorCount })}
            headingLevel={headingLevel}
          >
            {listed.placements.length > 0 ? (
              <PlacementList view={view(listed)} placements={medalPlacements(listed)} />
            ) : (
              <p className="py-3 text-muted">
                {listed.status === "finished" ? t("noResults") : t("unfinished")}
              </p>
            )}
          </ClassCard>
        </li>
      ))}
    </ul>
  );
}

function SearchView({
  slug,
  found,
  hasHits,
  query,
}: {
  slug: string;
  found: SearchResults;
  hasHits: boolean;
  query: string;
}) {
  const t = useTranslations("competitionResults");
  const { view, href, title, place } = useClassView(slug);
  const row = ({ listed, position, ref }: Found): FoundRow => ({
    id: `${listed.key}/${ref}/${String(position)}`,
    position,
    noPlace: listed.status === "finished" ? t("noPlace") : t("unfinished"),
    competitor: ref,
    view: view(listed),
    className: title(listed),
    classHref: href(listed),
  });

  return (
    <>
      {!hasHits && (
        <div>
          <p className="font-bold">{t("noHits", { query })}</p>
          <p className="text-muted">{t("noHitsHelp")}</p>
        </div>
      )}
      {found.competitors.length > 0 && (
        <Group
          id="found-competitors"
          title={t("foundCompetitors", { count: found.competitors.length })}
        >
          <FoundList rows={found.competitors.map(row)} place={place} />
        </Group>
      )}
      {found.clubs.map(({ club, found: own }, index) => (
        <Group
          key={club}
          id={`found-club-${String(index)}`}
          title={`${club} (${String(own.length)})`}
        >
          <FoundList rows={own.map(row)} place={place} />
        </Group>
      ))}
      {found.classes.length > 0 && (
        <Group id="found-classes" title={t("foundClasses", { count: found.classes.length })}>
          <ClassCards slug={slug} classes={found.classes} headingLevel={3} />
        </Group>
      )}
    </>
  );
}

function Group({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex w-full flex-col gap-3">
      <h2
        id={id}
        className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold wrap-anywhere text-navy-600 uppercase italic"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}
