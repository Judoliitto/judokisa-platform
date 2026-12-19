import { useLocale, useTranslations } from "use-intl";
import { serverApi } from "../lib/api.server";
import { formatDateRange } from "../lib/dates";
import type { Route } from "./+types/home";

// Front page: the competition calendar (ux-brief.md F1). Walking skeleton (#8): names and
// dates of the published competitions. Slice 1 adds the cards, date blocks, registration
// state, filters and past competitions (features/competitions.md §5).
export async function loader() {
  const { data, response } = await serverApi.GET("/competitions");
  if (!data) throw new Error(`listCompetitions answered ${String(response.status)}`);
  return { competitions: data.items };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const t = useTranslations();
  const locale = useLocale();
  const { competitions } = loaderData;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-8 px-4 py-10 lg:px-10">
      <title>{t("home.title")}</title>
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-display font-extrabold text-navy-600 uppercase italic">
          {t("home.heading")}
        </h1>
        <p className="font-semibold text-navy-800">{t("home.intro")}</p>
      </div>

      <section aria-labelledby="calendar-heading" className="flex flex-col gap-2">
        <h2
          id="calendar-heading"
          className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic"
        >
          {t("calendar.heading")}
        </h2>
        {competitions.length === 0 ? (
          <p className="py-5 text-muted">{t("calendar.empty")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {competitions.map((competition) => (
              <li key={competition.id} className="flex flex-col gap-1 py-5">
                <h3 className="font-display text-card-title font-extrabold text-ink italic">
                  {competition.name}
                </h3>
                <p className="text-meta text-muted">
                  {formatDateRange(competition.startsOn, competition.endsOn, locale)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
