// The parts of a competitor's record that the public page and the private record share
// (features/competitor-record.md §5). They take public data only (BR-REC-001): what is private is
// drawn by the private record itself, never passed through here.
import type { components } from "@judokisa/api-client";
import { displayWeightClass } from "@judokisa/format";
import { BarList, Medal, StatTiles, Table } from "@judokisa/ui";
import { useId, type ReactNode } from "react";
import { useLocale, useTranslations } from "use-intl";
import { inLocale } from "../../lib/competition";
import { formatDay } from "../../lib/dates";

type Achievements = components["schemas"]["CompetitorAchievements"];
type HistoryRow = components["schemas"]["CompetitionHistoryRow"];

export function RecordSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <h2
        id={id}
        className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold wrap-anywhere hyphens-auto text-navy-600 uppercase italic"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The number of competitions, and of 1st, 2nd and 3rd places. */
export function AchievementTiles({ summary }: { summary: Achievements }) {
  const t = useTranslations("competitorRecord");
  const places = [summary.firstPlaces, summary.secondPlaces, summary.thirdPlaces];
  return (
    <StatTiles
      items={[
        { label: t("competitions"), value: summary.competitions, isWide: true },
        ...places.map((count, index) => ({
          label: t("place", { place: index + 1 }),
          value: (
            <>
              <Medal place={index + 1} />
              <span>
                {count} <span aria-hidden="true">×</span>
              </span>
            </>
          ),
        })),
      ]}
    />
  );
}

/** Wins by winning score. "Not available" shows only when there are such wins (BR-REC-016). */
export function WinsByScore({ wins }: { wins: Achievements["winsByScore"] }) {
  const t = useTranslations("competitorRecord");
  return (
    <BarList
      items={[
        { label: t("scores.ippon"), value: wins.ippon },
        { label: t("scores.wazaAri"), value: wins.wazaAri },
        { label: t("scores.yuko"), value: wins.yuko },
        { label: t("scores.other"), value: wins.other },
        ...(wins.notAvailable > 0
          ? [{ label: t("scores.notAvailable"), value: wins.notAvailable }]
          : []),
      ]}
    />
  );
}

/** The competitions, newest first as the API gives them. */
export function CompetitionHistory({ rows }: { rows: readonly HistoryRow[] }) {
  const t = useTranslations("competitorRecord");
  const weights = useTranslations("competitors");
  const locale = useLocale();

  const category = ({ category: { code, name }, weightClass }: HistoryRow) => {
    const { text, finnishOnly } = inLocale(name, locale);
    const weight =
      weightClass === null
        ? null
        : weightClass === "open"
          ? weights("openWeight")
          : weights("weightClass", { weight: displayWeightClass(weightClass) });
    return (
      <>
        <abbr title={text} lang={finnishOnly ? "fi" : undefined} className="no-underline">
          {code}
        </abbr>
        {weight !== null && ` ${weight}`}
      </>
    );
  };
  const medal = ({ placement }: HistoryRow) =>
    placement === null ? (
      <span className="inline-flex size-8 shrink-0 items-center justify-center">–</span>
    ) : (
      <Medal place={placement} label={t("place", { place: placement })} />
    );

  return (
    <Table
      caption={t("historyCaption")}
      columns={[
        { key: "date", header: t("date") },
        { key: "competition", header: t("competition"), isRowHeader: true },
        { key: "category", header: t("category") },
        { key: "club", header: t("club") },
        { key: "placement", header: t("placement") },
      ]}
      rows={rows.map((row) => ({
        id: [row.competition.id, row.category.code, row.weightClass].join("/"),
        cells: {
          date: formatDay(row.date),
          competition: row.competition.name,
          category: category(row),
          club: row.club ?? "–",
          placement: medal(row),
        },
        phone: (
          <div className="flex gap-3">
            {medal(row)}
            <div className="flex min-w-0 flex-col wrap-anywhere hyphens-auto">
              <p className="font-display text-card-title font-extrabold italic">
                {row.competition.name}
              </p>
              <p className="text-meta text-muted">
                {formatDay(row.date)} · {category(row)}
              </p>
              {row.club !== null && <p className="text-meta text-muted">{row.club}</p>}
            </div>
          </div>
        ),
      }))}
    />
  );
}
