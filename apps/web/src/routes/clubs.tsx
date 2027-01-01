import { Button, Link, Search, TextField } from "@judokisa/ui";
import { createLogger } from "@judokisa/log";
import { Form, useLocation, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../i18n/locale";
import { serverApi } from "../lib/api.server";
import { PAGE_CACHE } from "../lib/cache";
import {
  CLUB_PAGE_SIZE,
  MAX_SEARCH,
  SEARCH_PARAM,
  countryName,
  listAllClubs,
  readSearch,
} from "../lib/clubs";
import { homePath, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/clubs";

// The public club list (features/clubs.md §4 listClubs, BR-CLB-001): the approved clubs with
// their country, and a search by name kept in the address. Server-rendered from the public
// API: the same page for every visitor of an address.

export const handle: PageHandle = {
  section: "competitions",
  back: ({ locale }) => ({ href: homePath(locale), name: "nav.competitions" }),
};

export function headers() {
  return { "Cache-Control": PAGE_CACHE.slow };
}

export async function loader({ request }: Route.LoaderArgs) {
  const q = readSearch(new URL(request.url).searchParams);
  const clubs = await listAllClubs(async (cursor) => {
    const { data, response } = await serverApi.GET("/clubs", {
      params: {
        query: {
          limit: CLUB_PAGE_SIZE,
          ...(q ? { q } : {}),
          ...(cursor ? { cursor } : {}),
        },
      },
    });
    if (!data) throw new Error(`listClubs answered ${String(response.status)}`);
    return data;
  }, createLogger());
  return { clubs, q };
}

export default function Clubs({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("clubs");
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  const { clubs, q } = loaderData;
  const pathname = pathInLocale("/seurat", locale);

  return (
    <div className="mx-auto flex max-w-page flex-col gap-8 px-4 py-10 lg:px-10">
      <title>{t("title")}</title>
      <meta name="description" content={t("description")} />
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-display font-extrabold text-navy-600 uppercase italic">
          {t("heading")}
        </h1>
        <p className="font-semibold text-navy-800">{t("intro")}</p>
      </div>

      <Form
        // Remounted on every address, so the field shows the search of the page.
        key={search}
        method="get"
        action={pathname}
        preventScrollReset
        // An empty search leaves the address clean. Without JavaScript the browser sends
        // the form as it is, which shows the same page.
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get(SEARCH_PARAM);
          const text = typeof value === "string" ? value.trim() : "";
          const query = new URLSearchParams(text ? { [SEARCH_PARAM]: text } : {}).toString();
          void navigate(query ? `${pathname}?${query}` : pathname, { preventScrollReset: true });
        }}
        role="search"
        aria-label={t("search.label")}
        className="flex flex-col gap-4 lg:flex-row lg:items-end"
      >
        <div className="lg:flex-1">
          <TextField
            label={t("search.field")}
            name={SEARCH_PARAM}
            type="search"
            icon={Search}
            defaultValue={q}
            maxLength={MAX_SEARCH}
          />
        </div>
        <Button type="submit">{t("search.submit")}</Button>
      </Form>

      <div className="flex flex-col gap-4">
        <p role="status" className="text-meta text-muted">
          {clubs.length === 0 ? t("empty") : t("count", { count: clubs.length })}
        </p>
        {q && (
          <p>
            <Link variant="standalone" href={pathname}>
              {t("search.clear")}
            </Link>
          </p>
        )}
        {clubs.length > 0 && (
          <ul
            aria-label={t("heading")}
            className="grid grid-cols-1 gap-x-10 border-t-2 border-navy-600 md:grid-cols-2 lg:grid-cols-3"
          >
            {clubs.map((club) => (
              <li key={club.id} className="flex flex-col gap-1 border-b border-line py-3">
                <span className="font-semibold text-ink">{club.name}</span>
                <span className="text-meta text-muted">{countryName(club.country, locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
