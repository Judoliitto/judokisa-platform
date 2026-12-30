import { useState, type ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";
import { Button as AriaButton } from "react-aria-components";
import { cx } from "../classes.ts";
import { Dialog } from "../Dialog.tsx";
import type { ScoreKey } from "./labels.ts";
import { matchOutcome, SIDES, type MatchOutcome } from "./logic.ts";
import { Person } from "./Person.tsx";
import type { ResultsMatch, ResultsSide, ResultsSideScore } from "./types.ts";
import type { ResultsView } from "./view.ts";

/** The judogi's colour as a bar: filled or outlined. Always with the colour in words. */
function Judogi({ side, className }: { side: ResultsSide; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "w-2 shrink-0 border-outline",
        side === "blue" ? "border-judogi-blue bg-judogi-blue" : "border-border-strong bg-bg",
        className,
      )}
    />
  );
}

/** What the marks of a match mean, above the matches. */
export function MatchLegend({ view, withScores }: { view: ResultsView; withScores?: boolean }) {
  const { labels } = view;
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-muted">
      <span className="inline-flex items-center gap-2">
        <Judogi side="blue" className="h-4" />
        {labels.blueGi}
      </span>
      <span className="inline-flex items-center gap-2">
        <Judogi side="white" className="h-4" />
        {labels.whiteGi}
      </span>
      <span className="inline-flex items-center gap-2">
        <WinnerMark />
        {labels.winner}
      </span>
      {withScores && <ScoreTerms view={view} />}
    </p>
  );
}

/** The winner's check mark. Always with "Voittaja" in words. */
function WinnerMark() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-navy-600 text-on-navy"
    >
      <Check className="size-4" />
    </span>
  );
}

const SCORE_KEYS = ["ippon", "wazaAri", "yuko", "shido"] as const;

const SCORE_COLORS: Record<ScoreKey, string> = {
  ippon: "border-navy-600 bg-bg text-navy-600",
  wazaAri: "border-navy-600 bg-bg text-navy-600",
  yuko: "border-navy-600 bg-bg text-navy-600",
  shido: "border-warning-fg bg-warning-bg text-warning-fg",
  hansokuMake: "border-error-fg bg-error-bg text-error-fg",
};

/** A score or penalty as a letter and a number. Always with the term in words. */
function ScoreBadge({ scoreKey, children }: { scoreKey: ScoreKey; children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex min-w-6 items-center justify-center rounded-sm border px-1 text-label font-bold tabular-nums",
        SCORE_COLORS[scoreKey],
      )}
    >
      {children}
    </span>
  );
}

function ScoreTerms({ view }: { view: ResultsView }) {
  const { scoreShort, scoreTerms } = view.labels;
  return ([...SCORE_KEYS, "hansokuMake"] as const).map((key) => (
    <span key={key} className="inline-flex items-center gap-1">
      <ScoreBadge scoreKey={key}>{scoreShort[key]}</ScoreBadge>
      {scoreTerms[key].toLocaleLowerCase("fi")}
    </span>
  ));
}

/** What the score badges of a match mean. */
export function ScoreLegend({ view }: { view: ResultsView }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-muted">
      <ScoreTerms view={view} />
    </p>
  );
}

function ScoreMarks({ view, score }: { view: ResultsView; score: ResultsSideScore }) {
  const { scoreShort, scoreTerms } = view.labels;
  const marks: [ScoreKey, number | null][] = SCORE_KEYS.filter((key) => score[key] > 0).map(
    (key) => [key, score[key]],
  );
  if (score.hansokuMake) marks.push(["hansokuMake", null]);
  if (marks.length === 0) return null;
  return (
    <span className="flex shrink-0 gap-1">
      {marks.map(([key, count]) => (
        <ScoreBadge key={key} scoreKey={key}>
          {scoreShort[key]}
          {count}
        </ScoreBadge>
      ))}
      <span className="sr-only">
        {marks
          .map(([key, count]) => `${count === null ? "" : `${String(count)} `}${scoreTerms[key]}`)
          .join(", ")}
      </span>
    </span>
  );
}

function Outcome({ view, outcome }: { view: ResultsView; outcome: MatchOutcome }) {
  const time = [outcome.isGoldenScore && view.labels.goldenScore, outcome.duration]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <b className="font-bold">{outcome.decision}</b>
      {outcome.note && ` (${outcome.note})`}
      {time && !outcome.isWalkover && ` · ${time}`}
    </>
  );
}

function MatchDialog({
  view,
  match,
  title,
  isOpen,
  onOpenChange,
}: {
  view: ResultsView;
  match: ResultsMatch;
  title: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}) {
  const { labels } = view;
  const outcome = matchOutcome(match, labels);
  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} title={title} closeLabel={labels.close}>
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">{labels.scores}</caption>
        <thead>
          <tr className="text-label text-muted">
            <th scope="col" className="border-b border-border py-2 text-left font-bold">
              {labels.competitor}
            </th>
            {SCORE_KEYS.map((key) => (
              <th
                key={key}
                scope="col"
                className="w-12 border-b border-border py-2 text-center font-bold wrap-anywhere hyphens-auto"
              >
                {labels.scoreTerms[key]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SIDES.map((side) => {
            const ref = match[side];
            const isWinner = match.winner === side;
            return (
              <tr key={side}>
                <th
                  scope="row"
                  className={cx(
                    "border-b border-line py-2 text-left",
                    isWinner ? "font-bold" : "font-regular",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Judogi side={side} className="self-stretch" />
                    <span className="min-w-0">
                      <span className="sr-only">{labels[side]}: </span>
                      {ref === null ? labels.notKnown : <Person view={view} competitor={ref} />}
                      {isWinner && (
                        <span className="flex items-center gap-1 text-meta font-bold text-navy-600">
                          <WinnerMark />
                          {labels.winner}
                        </span>
                      )}
                    </span>
                  </span>
                </th>
                {SCORE_KEYS.map((key) => (
                  <td key={key} className="border-b border-line py-2 text-center tabular-nums">
                    {match.score && !outcome?.isWalkover ? match.score[side][key] : "–"}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {outcome && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
          <dt className="text-muted">{labels.decision}</dt>
          <dd className="font-semibold">
            {outcome.decision}
            {outcome.note && ` (${outcome.note})`}
          </dd>
          {outcome.duration && (
            <>
              <dt className="text-muted">
                {outcome.isGoldenScore ? labels.goldenScore : labels.duration}
              </dt>
              <dd className="font-semibold">{outcome.duration}</dd>
            </>
          )}
        </dl>
      )}
    </Dialog>
  );
}

export interface MatchCardProps {
  view: ResultsView;
  match: ResultsMatch;
  /** The round or pool, e.g. "Puolivälierä": part of the match's name. */
  round?: string | undefined;
  /** In a bracket: smaller, without the score marks. */
  isCompact?: boolean;
  /** A pool match of one who withdrew: listed, but not counted (BR-RES-035). */
  isVoid?: boolean;
}

/**
 * One match: blue above white, the winner with a check mark, and how it was won. A finished
 * match opens its details; an unplayed or ongoing one says so.
 */
export function MatchCard({ view, match, round, isCompact, isVoid }: MatchCardProps) {
  const { labels } = view;
  const [isOpen, setOpen] = useState(false);
  const outcome = matchOutcome(match, labels);
  const isLive = match.status === "in_progress";
  const name = [labels.matchNumber(match.number), round].filter(Boolean).join(", ");
  const number = (
    <span className="whitespace-nowrap text-muted">{labels.matchShort(match.number)}</span>
  );
  const foot =
    "flex min-h-8 w-full flex-wrap items-center gap-x-2 px-2 py-1 text-left text-meta wrap-anywhere hyphens-auto";

  let state: ReactNode = labels.notFought;
  if (isLive) state = labels.inProgress;
  else if (match.status === "finished") state = null;

  return (
    <article
      aria-label={name}
      tabIndex={-1}
      data-match={match.number}
      className={cx(
        "w-full min-w-0 rounded-sm bg-bg",
        isLive && "border-outline border-success-fg shadow-card",
        !isLive && match.status === "scheduled" && "border border-dashed border-border-strong",
        match.status === "finished" && "border border-border shadow-card",
      )}
    >
      {SIDES.map((side) => {
        const ref = match[side];
        const isWinner = match.winner === side;
        return (
          <div
            key={side}
            className={cx(
              "flex min-h-11 items-center gap-2 border-b border-line pr-2",
              isCompact ? "text-meta" : "text-body",
              isWinner ? "bg-sky-50 font-bold text-ink" : "text-muted",
            )}
          >
            <Judogi side={side} className="self-stretch" />
            <span className="sr-only">{labels[side]}: </span>
            <span className="min-w-0 flex-1 py-1">
              {ref === null ? (
                <span className="text-meta">{match.isBye ? labels.bye : labels.notKnown}</span>
              ) : (
                <Person view={view} competitor={ref} isQuiet={match.winner !== null && !isWinner} />
              )}
            </span>
            {!isCompact && match.score && !outcome?.isWalkover && (
              <ScoreMarks view={view} score={match.score[side]} />
            )}
            {isWinner && (
              <span className="flex shrink-0">
                <WinnerMark />
                <span className="sr-only">{labels.winner}</span>
              </span>
            )}
          </div>
        );
      })}
      {isVoid && (
        <p className="border-b border-line px-2 py-1 text-meta font-semibold">
          {labels.notCounted}
        </p>
      )}
      {outcome ? (
        <AriaButton
          onPress={() => {
            setOpen(true);
          }}
          aria-haspopup="dialog"
          className={cx(foot, "min-h-11 cursor-pointer data-hovered:bg-surface")}
        >
          {number}
          <span className="min-w-0 flex-1">
            <Outcome view={view} outcome={outcome} />
          </span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-navy-600" />
          <span className="sr-only">{labels.showMatch}</span>
        </AriaButton>
      ) : (
        <p className={cx(foot, isLive && "bg-success-bg font-bold text-success-fg")}>
          {isLive && (
            <span
              aria-hidden="true"
              className="size-2 shrink-0 animate-live-pulse rounded-full bg-success-dot"
            />
          )}
          {isLive ? <span>{labels.matchShort(match.number)}</span> : number}
          <span>{state}</span>
        </p>
      )}
      {isOpen && (
        <MatchDialog view={view} match={match} title={name} isOpen onOpenChange={setOpen} />
      )}
    </article>
  );
}

/** Matches as boxes, one, two or three across. */
export function MatchList({
  view,
  matches,
  round,
  rounds,
  voided,
}: {
  view: ResultsView;
  matches: readonly ResultsMatch[];
  /** The round or pool of all of them, or `rounds` for one by match number. */
  round?: string | undefined;
  rounds?: ReadonlyMap<number, string> | undefined;
  voided?: ((match: ResultsMatch) => boolean) | undefined;
}) {
  return (
    <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      {matches.map((match) => (
        <li key={match.number} className="min-w-0">
          <MatchCard
            view={view}
            match={match}
            round={rounds?.get(match.number) ?? round}
            isVoid={voided?.(match) ?? false}
          />
        </li>
      ))}
    </ul>
  );
}
