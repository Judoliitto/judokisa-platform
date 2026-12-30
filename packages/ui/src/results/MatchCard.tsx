import { useState, type ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";
import { Button as AriaButton } from "react-aria-components";
import { cx } from "../classes.ts";
import { Dialog } from "../Dialog.tsx";
import { IconButton } from "../IconButton.tsx";
import type { PenaltyKey, ScoreKey } from "./labels.ts";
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

const POINT_KEYS = ["ippon", "wazaAri", "yuko"] as const;

const PENALTY_COLORS: Record<PenaltyKey, string> = {
  shido: "border-warning-fg bg-warning-bg text-warning-fg",
  hansokuMake: "border-error-fg bg-error-bg text-error-fg",
};

const BADGE =
  "inline-flex min-w-6 items-center justify-center rounded-sm border px-1 font-bold tabular-nums";

/** Ippons, waza-aris and yukos side by side, as on a scoreboard: 110. */
function Points({ points }: { points: readonly number[] }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        BADGE,
        "border-navy-600 bg-bg text-meta tracking-wide text-navy-600",
        // Ten yukos would read as another score without a space.
        points.some((count) => count > 9) && "gap-1",
      )}
    >
      {points.map((count, index) => (
        <span key={index}>{count}</span>
      ))}
    </span>
  );
}

/** A penalty as a letter, shidos with their number. Always with the term in words. */
function PenaltyBadge({ penalty, children }: { penalty: PenaltyKey; children: ReactNode }) {
  return (
    <span aria-hidden="true" className={cx(BADGE, "text-label", PENALTY_COLORS[penalty])}>
      {children}
    </span>
  );
}

function ScoreTerms({ view }: { view: ResultsView }) {
  const { scoreShort, scoreTerms } = view.labels;
  const term = (key: ScoreKey) => scoreTerms[key].toLocaleLowerCase("fi");
  return (
    <>
      {POINT_KEYS.map((key) => (
        <span key={key} className="inline-flex items-center gap-1">
          <Points points={POINT_KEYS.map((other) => (other === key ? 1 : 0))} />
          {term(key)}
        </span>
      ))}
      {(["shido", "hansokuMake"] as const).map((key) => (
        <span key={key} className="inline-flex items-center gap-1">
          <PenaltyBadge penalty={key}>{scoreShort[key]}</PenaltyBadge>
          {term(key)}
        </span>
      ))}
    </>
  );
}

/** What the scores and penalties of a match mean. */
export function ScoreLegend({ view }: { view: ResultsView }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-muted">
      <ScoreTerms view={view} />
    </p>
  );
}

function ScoreMarks({ view, score }: { view: ResultsView; score: ResultsSideScore }) {
  const { scoreShort, scoreTerms } = view.labels;
  const said = [
    ...POINT_KEYS.map((key) => `${String(score[key])} ${scoreTerms[key]}`),
    ...(score.shido > 0 ? [`${String(score.shido)} ${scoreTerms.shido}`] : []),
    ...(score.hansokuMake ? [scoreTerms.hansokuMake] : []),
  ];
  return (
    <span className="flex shrink-0 items-center gap-1">
      {score.shido > 0 && (
        <PenaltyBadge penalty="shido">
          {scoreShort.shido}
          {score.shido}
        </PenaltyBadge>
      )}
      {score.hansokuMake && (
        <PenaltyBadge penalty="hansokuMake">{scoreShort.hansokuMake}</PenaltyBadge>
      )}
      <Points points={POINT_KEYS.map((key) => score[key])} />
      <span className="sr-only">{said.join(", ")}</span>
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

/** The way to the next match of one side. */
export interface NextMatch {
  /** e.g. "Voittaja: ottelu 5, välierä". */
  label: string;
  onPress: () => void;
}

export interface MatchCardProps {
  view: ResultsView;
  match: ResultsMatch;
  /** The round or pool, e.g. "Puolivälierä": part of the match's name. */
  round?: string | undefined;
  /** In a bracket: smaller, without the scores, which its details show instead. */
  isCompact?: boolean;
  /** The final of a bracket: with a navy edge. */
  isFinal?: boolean;
  /** A pool match of one who withdrew: listed, but not counted (BR-RES-035). */
  isVoid?: boolean;
  /** An arrow on the row of each side that has a next match; none for one who was out. */
  next?: Partial<Record<ResultsSide, NextMatch>> | undefined;
  /** The match that an arrow led to: with a ring, so that the eye finds it. */
  isArrived?: boolean;
  /** The focus has moved on from the card that an arrow led to. */
  onLeave?: (() => void) | undefined;
}

/**
 * One match: blue above white, the winner with a check mark, and how it was won. In a
 * bracket a finished match opens its details; an unplayed or ongoing one says so.
 */
export function MatchCard({
  view,
  match,
  round,
  isCompact,
  isFinal,
  isVoid,
  next,
  isArrived,
  onLeave,
}: MatchCardProps) {
  const { labels } = view;
  const [isOpen, setOpen] = useState(false);
  const outcome = matchOutcome(match, labels);
  const isLive = match.status === "in_progress";
  const hasArrows = Boolean(next?.blue ?? next?.white);
  const name = [labels.matchNumber(match.number), round].filter(Boolean).join(", ");
  const number = (
    <span className="whitespace-nowrap text-muted">{labels.matchShort(match.number)}</span>
  );
  const foot =
    "flex min-h-8 w-full flex-wrap items-center gap-x-2 px-2 py-1 text-left text-meta wrap-anywhere hyphens-auto";

  let state: ReactNode = labels.notFought;
  if (isLive) state = labels.inProgress;
  else if (outcome) state = <Outcome view={view} outcome={outcome} />;
  else if (match.status === "finished") state = null;

  return (
    <article
      aria-label={name}
      // Every fought match can be reached with the keyboard (AC-RES-011): by its buttons, or
      // the card itself when it has none.
      tabIndex={outcome && !isCompact && !hasArrows ? 0 : -1}
      data-match={match.number}
      // Also when it moves to a button inside: two rings would hide which one has the focus.
      onBlur={(event) => {
        if (isArrived && event.target === event.currentTarget) onLeave?.();
      }}
      className={cx(
        "w-full min-w-0 rounded-sm bg-bg",
        isLive && "border-outline border-success-fg shadow-card",
        !isLive && match.status === "scheduled" && "border border-dashed border-border-strong",
        match.status === "finished" && "shadow-card",
        match.status === "finished" &&
          (isFinal ? "border-outline border-navy-600" : "border border-border"),
        isArrived && "focus-ring",
      )}
    >
      {SIDES.map((side) => {
        const ref = match[side];
        const isWinner = match.winner === side;
        const way = next?.[side];
        return (
          <div
            key={side}
            className={cx(
              "flex min-h-11 items-center gap-2 border-b border-line",
              !hasArrows && "pr-2",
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
            {/* Keeps the loser's score under or over the winner's. */}
            {!isCompact && match.winner !== null && !isWinner && (
              <span aria-hidden="true" className="w-5 shrink-0" />
            )}
            {way && <IconButton icon={ChevronRight} label={way.label} onPress={way.onPress} />}
            {hasArrows && !way && <span aria-hidden="true" className="w-11 shrink-0" />}
          </div>
        );
      })}
      {isVoid && (
        <p className="border-b border-line px-2 py-1 text-meta font-semibold">
          {labels.notCounted}
        </p>
      )}
      {outcome && isCompact ? (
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
