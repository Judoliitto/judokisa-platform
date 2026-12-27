// Every match of the private record, under its competition (features/competitor-record.md §5).
import { Link, StatusBadge } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { formatDay } from "../../lib/dates";
import { competitorPath } from "../../lib/navigation";
import {
  known,
  matchGroups,
  OTHER_REASONS,
  ROUNDS,
  type CompetitorRecord,
  type MatchGroup,
  type RecordMatch,
} from "../../lib/record";
import { CategoryName, CompetitionName } from "./parts";

export function MatchList({ record }: { record: CompetitorRecord }) {
  const t = useTranslations("privateRecord");
  const groups = matchGroups(record);
  if (groups.length === 0) return <p className="py-5 text-muted">{t("noMatches")}</p>;
  return (
    <div className="flex flex-col gap-5 pt-5">
      {groups.map((group) => (
        <Group key={group.key} group={group} />
      ))}
    </div>
  );
}

function Group({ group: { row, matches } }: { group: MatchGroup }) {
  const t = useTranslations("privateRecord");
  const shared = useTranslations("competitorRecord");
  const { wins, losses, placement } = row;
  return (
    <section>
      <div className="rounded-sm bg-surface px-3 py-2 wrap-anywhere hyphens-auto">
        <h3 className="font-display text-card-title font-extrabold italic">
          <CompetitionName {...row} />
        </h3>
        <p className="text-meta text-muted">
          {formatDay(row.date)} · <CategoryName {...row} />
          {placement !== null && ` · ${shared("place", { place: placement })}`}
          {` · ${t("groupRecord", { wins, losses })}`}
        </p>
      </div>
      <ul>
        {matches.map((match) => (
          <MatchRow key={match.id} match={match} />
        ))}
      </ul>
    </section>
  );
}

const TONES = { win: "success", loss: "error", none: "neutral" } as const;

function MatchRow({ match }: { match: RecordMatch }) {
  const t = useTranslations("privateRecord");
  const locale = useLocale() === "en" ? "en" : "fi";
  const { opponent, winningScore, techniqueType } = match;
  const result = match.result ?? "none";
  const round = known(ROUNDS, match.round);
  const reason = known(OTHER_REASONS, match.otherReason);
  // What the data doesn't have is left out; only a missing score is said to be missing.
  const facts = [
    winningScore !== null && {
      label: t("score"),
      value: reason
        ? t("otherBecause", { reason: t(`reasons.${reason}`) })
        : t(`scores.${winningScore}`),
    },
    techniqueType !== null && { label: t("technique"), value: t(`techniques.${techniqueType}`) },
    round !== null && { label: t("round"), value: t(`rounds.${round}`) },
  ].filter((fact) => fact !== false);

  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line py-3">
      <div className="w-20 shrink-0">
        <StatusBadge tone={TONES[result]} variant="chip">
          {t(`result.${result}`)}
        </StatusBadge>
      </div>
      <div className="flex min-w-0 flex-1 basis-line-part flex-col gap-1 wrap-anywhere hyphens-auto lg:flex-row lg:gap-3">
        <div className="min-w-0 lg:flex-1">
          <p className="font-bold">
            {opponent.publicPageId !== null && opponent.name !== null ? (
              <Link href={competitorPath(locale, opponent.publicPageId)}>{opponent.name}</Link>
            ) : (
              (opponent.name ?? t("unnamed"))
            )}
          </p>
          {opponent.club !== null && <p className="text-meta text-muted">{opponent.club}</p>}
        </div>
        <dl className="flex min-w-0 flex-wrap gap-x-4 text-meta lg:flex-1">
          {facts.map(({ label, value }) => (
            <div key={label} className="flex flex-wrap gap-x-1">
              <dt className="text-muted">{label}:</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </li>
  );
}
