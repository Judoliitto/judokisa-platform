import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { cx } from "../classes.ts";
import { Choices } from "./Choices.tsx";
import {
  contenders,
  depthOf,
  goneOn,
  inNumberOrder,
  mainBracket,
  matchMap,
  nextMatch,
  pick,
  repechageBrackets,
  SIDES,
  type BracketNode,
} from "./logic.ts";
import type { ResultsLabels } from "./labels.ts";
import { MatchCard, MatchLegend, ScoreLegend, type NextMatch } from "./MatchCard.tsx";
import { CompetitorDisclosure } from "./Placements.tsx";
import { Section, Subheading } from "./Section.tsx";
import type { ResultsMatch, ResultsSide, ResultsStructure } from "./types.ts";
import { nameOf, type ResultsView } from "./view.ts";

export interface BracketProps {
  view: ResultsView;
  matches: readonly ResultsMatch[];
  /** A knock-out whose rounds form a bracket (`isBracket`). */
  structure: ResultsStructure;
}

const stageName = (labels: ResultsLabels, stages: number, index: number) =>
  stages > 1 ? labels.repechageRound(index + 1) : labels.repechage;

/** The round of every match, as its name is shown. */
export function roundNames(view: ResultsView, structure: ResultsStructure): Map<number, string> {
  const { labels } = view;
  const names = new Map<number, string>();
  for (const round of structure.rounds ?? []) {
    for (const number of round.matches) names.set(number, labels.rounds[round.name] ?? round.name);
  }
  const stages = structure.repechage ?? [];
  stages.forEach((stage, index) => {
    for (const number of stage.matches) names.set(number, stageName(labels, stages.length, index));
  });
  for (const number of structure.bronze ?? []) names.set(number, labels.bronzeMatch);
  return names;
}

/**
 * A match with the matches that feed it before it, joined by lines. The way of those who can
 * still win the bracket, in the end of its winner, is thicker and navy.
 */
function Branch({
  view,
  node,
  rounds,
  inside,
  isFinal,
}: {
  view: ResultsView;
  node: BracketNode;
  rounds: ReadonlyMap<number, string>;
  /** Who can still win the bracket. */
  inside: ReadonlySet<string>;
  isFinal?: boolean;
}) {
  const { match, feeders } = node;
  const competitor = match.blue ?? match.white;
  const isInside = (feeder: BracketNode | undefined) =>
    inside.has((feeder && goneOn(feeder.match)) ?? "");
  const [upper, lower] = feeders;
  const isPair = lower !== undefined;
  return (
    <div className="flex items-stretch justify-end">
      {feeders.length > 0 && (
        // The feeders may differ in height, and the next match is at the middle of both. So the
        // line down is drawn at full height, each half in its colour, and each feeder covers
        // what is outside its own middle.
        <div
          className={cx(
            "relative isolate flex flex-col",
            isPair &&
              "before:absolute before:top-0 before:right-3 before:bottom-1/2 before:-z-10 after:absolute after:top-1/2 after:right-3 after:bottom-0 after:-z-10",
            isPair &&
              (isInside(upper)
                ? "before:-mb-px before:border-r-2 before:border-navy-600"
                : "before:border-r before:border-border-strong"),
            isPair &&
              (isInside(lower)
                ? "after:-mt-px after:border-r-2 after:border-navy-600"
                : "after:border-r after:border-border-strong"),
          )}
        >
          {feeders.map((feeder, index) => (
            <div
              key={feeder.match.number}
              className={cx(
                "relative flex flex-auto justify-end pr-6",
                "before:absolute before:top-1/2 before:right-3 before:z-10 before:w-3",
                isInside(feeder)
                  ? "before:-translate-y-1/2 before:border-t-2 before:border-navy-600"
                  : "before:border-t before:border-border-strong",
                isPair && "after:absolute after:right-3 after:w-1 after:bg-bg",
                isPair && index === 0 && "after:top-0 after:bottom-1/2",
                isPair && index === 1 && "after:top-1/2 after:bottom-0",
              )}
            >
              <Branch view={view} node={feeder} rounds={rounds} inside={inside} />
            </div>
          ))}
        </div>
      )}
      <div
        className={cx(
          "relative flex w-bracket-column shrink-0 items-center py-2",
          feeders.length > 0 && "before:absolute before:top-1/2 before:-left-3 before:w-3",
          feeders.length > 0 &&
            (feeders.some(isInside)
              ? "before:-translate-y-1/2 before:border-t-2 before:border-navy-600"
              : "before:border-t before:border-border-strong"),
        )}
      >
        {match.isBye ? (
          <div className="w-full rounded-sm border border-dashed border-border-strong px-2 py-1 text-meta wrap-anywhere text-muted">
            {/* A card has its round in its name; a stub says it for a screen reader. */}
            <span className="sr-only">{rounds.get(match.number)}: </span>
            {competitor !== null && <span className="block">{nameOf(view, competitor)}</span>}
            {view.labels.bye}
          </div>
        ) : (
          <MatchCard
            view={view}
            match={match}
            round={rounds.get(match.number)}
            isCompact
            {...(isFinal && { isFinal })}
          />
        )}
      </div>
    </div>
  );
}

/** A bracket drawn from left to right, in a region that scrolls sideways when it is wider. */
export function BracketChart({
  view,
  node,
  headings,
  label,
  rounds,
  isFinal,
}: {
  view: ResultsView;
  node: BracketNode;
  /** One for each column, the first round first. */
  headings: readonly string[];
  label: string;
  rounds: ReadonlyMap<number, string>;
  /** Whether the last match is the final, which stands out. */
  isFinal?: boolean;
}) {
  return (
    <div className="@container w-full min-w-0">
      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        className="relative -mx-1 overflow-x-auto p-1"
      >
        {/* The one inline style: the number of columns, which the column width follows. */}
        <div className="bracket w-max" style={{ "--rounds": headings.length } as CSSProperties}>
          <div aria-hidden="true" className="mb-2 grid grid-cols-bracket gap-6">
            {headings.map((heading, index) => (
              <span
                key={index}
                className={cx(
                  "px-2 py-1 text-meta font-bold",
                  isFinal && index === headings.length - 1
                    ? "bg-navy-600 text-on-navy"
                    : "bg-surface",
                )}
              >
                {heading}
              </span>
            ))}
          </div>
          <Branch
            view={view}
            node={node}
            rounds={rounds}
            inside={contenders(node)}
            {...(isFinal && { isFinal })}
          />
        </div>
      </div>
    </div>
  );
}

function Chart({ view, matches, structure }: BracketProps) {
  const { labels } = view;
  const map = matchMap(matches);
  const rounds = roundNames(view, structure);
  const bronze = pick(structure.bronze ?? [], map);
  const trees = repechageBrackets(structure, map);
  const stages = structure.repechage ?? [];
  // The repechage's rounds in order, then the bronze matches: the chart's columns, and the
  // headings of the list when the matches form no brackets.
  const others: Part[] = [
    ...stages.map((stage, index) => ({
      heading: stageName(labels, stages.length, index),
      matches: pick(stage.matches, map),
    })),
    { heading: labels.bronzeMatch, matches: bronze },
  ];
  const depth = Math.max(1, ...(trees ?? []).map(depthOf));
  return (
    <div className="flex flex-col gap-6">
      <BracketChart
        view={view}
        node={mainBracket(structure, map)}
        headings={(structure.rounds ?? []).map((round) => labels.rounds[round.name] ?? round.name)}
        label={labels.bracket}
        rounds={rounds}
        isFinal
      />
      {others.some((part) => part.matches.length > 0) && (
        <div className="flex flex-col gap-2">
          <Subheading>{labels.repechageAndBronze}</Subheading>
          {trees ? (
            <div className="flex flex-wrap gap-6">
              {trees.map((tree, index) => (
                <div
                  key={tree.match.number}
                  // Two of up to two columns fit side by side; longer ones don't.
                  className={cx(
                    "min-w-0 flex-1",
                    depth > 2 ? "basis-full" : "basis-full lg:basis-side",
                  )}
                >
                  <BracketChart
                    view={view}
                    node={tree}
                    headings={others.slice(-depth).map((part) => part.heading)}
                    label={labels.repechageBracket(index + 1)}
                    rounds={rounds}
                  />
                </div>
              ))}
            </div>
          ) : (
            others
              .filter((part) => part.matches.length > 0)
              .map((part) => (
                <RoundPart
                  key={part.heading}
                  view={view}
                  part={{ ...part, matches: inNumberOrder(part.matches) }}
                  rounds={rounds}
                  level={4}
                />
              ))
          )}
        </div>
      )}
    </div>
  );
}

interface Part {
  heading: string;
  matches: ResultsMatch[];
}

/** The matches of one round under its name: those fought as cards, and who had a bye. */
function RoundPart({
  view,
  part,
  rounds,
  level,
  next,
  arrived,
  onLeave,
}: {
  view: ResultsView;
  part: Part;
  rounds: ReadonlyMap<number, string>;
  level?: 3 | 4;
  /** The next match of each side of a match. */
  next?: (match: ResultsMatch) => Partial<Record<ResultsSide, NextMatch>>;
  /** The number of the match that an arrow led to. */
  arrived?: number | null;
  /** The focus has moved on from that match. */
  onLeave?: () => void;
}) {
  const byes = part.matches.filter((match) => match.isBye);
  return (
    <div className="flex flex-col gap-2">
      <Subheading {...(level && { level })}>{part.heading}</Subheading>
      <CompetitorDisclosure
        view={view}
        summary={view.labels.byes(byes.length)}
        competitors={byes.flatMap((match) => match.blue ?? match.white ?? [])}
      />
      <ul className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
        {part.matches
          .filter((match) => !match.isBye)
          .map((match) => (
            <li key={match.number} className="min-w-0">
              <MatchCard
                view={view}
                match={match}
                round={rounds.get(match.number)}
                next={next?.(match)}
                isArrived={match.number === arrived}
                onLeave={onLeave}
              />
            </li>
          ))}
      </ul>
    </div>
  );
}

interface Group {
  id: string;
  label: string;
  parts: Part[];
}

function groupsOf({ view, matches, structure }: BracketProps): Group[] {
  const { labels } = view;
  const map = matchMap(matches);
  const rounds = structure.rounds ?? [];
  const stages = structure.repechage ?? [];
  const bronze = pick(structure.bronze ?? [], map);
  const groups: Group[] = rounds.slice(0, -1).map((round) => ({
    id: round.name,
    label: labels.roundGroups[round.name] ?? round.name,
    parts: [
      { heading: labels.rounds[round.name] ?? round.name, matches: pick(round.matches, map) },
    ],
  }));
  if (stages.length > 0) {
    groups.push({
      id: "repechage",
      label: labels.repechage,
      parts: stages.map((stage, index) => ({
        heading: stageName(labels, stages.length, index),
        matches: pick(stage.matches, map),
      })),
    });
  }
  const final = rounds.at(-1);
  if (final) {
    const heading = labels.rounds[final.name] ?? final.name;
    const parts = [{ heading, matches: pick(final.matches, map) }];
    if (bronze.length > 0) parts.push({ heading: labels.bronzeMatch, matches: bronze });
    groups.push({
      id: "medals",
      label: bronze.length > 0 ? labels.medalMatches : heading,
      parts,
    });
  }
  return groups;
}

/** What the reader has chosen on a knock-out, so that the app can put it back. */
export interface ResultsChoices {
  view?: "rounds" | "chart";
  round?: string;
}

export interface ChoiceMemory {
  initialChoices?: ResultsChoices | undefined;
  onChoices?: ((changed: ResultsChoices) => void) | undefined;
}

/** Round by round: the phone's view, and the plain reading order. */
function Rounds(props: BracketProps & ChoiceMemory) {
  const { view, matches, structure } = props;
  const { labels } = view;
  const groups = groupsOf(props);
  const rounds = roundNames(view, structure);
  const groupOf = (number: number) =>
    groups.find((group) =>
      group.parts.some((part) => part.matches.some((match) => match.number === number)),
    )?.id;
  const ongoing = matches.find((match) => match.status === "in_progress");
  const [chosen, setOwnChosen] = useState<string | null>(props.initialChoices?.round ?? null);
  const setChosen = (round: string | null) => {
    setOwnChosen(round);
    setArrived(null);
    if (round !== null) props.onChoices?.({ round });
  };
  const selected = chosen ?? (ongoing && groupOf(ongoing.number)) ?? "medals";
  const [target, setTarget] = useState<number | null>(null);
  const [arrived, setArrived] = useState<number | null>(null);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (target === null) return;
    container.current?.querySelector<HTMLElement>(`[data-match="${String(target)}"]`)?.focus();
    setTarget(null);
  }, [target]);

  const waysFrom = (match: ResultsMatch) => {
    const ways: Partial<Record<ResultsSide, NextMatch>> = {};
    if (match.winner === null) return ways;
    for (const side of SIDES) {
      const next = nextMatch(match[side], match.number, matches);
      if (!next) continue;
      ways[side] = {
        label: (side === match.winner ? labels.winnerTo : labels.loserTo)(
          next.number,
          (rounds.get(next.number) ?? "").toLocaleLowerCase("fi"),
        ),
        onPress: () => {
          setChosen(groupOf(next.number) ?? null);
          setTarget(next.number);
          setArrived(next.number);
        },
      };
    }
    return ways;
  };

  return (
    <div ref={container} className="flex flex-col gap-4">
      <ScoreLegend view={view} />
      <Choices
        label={labels.round}
        variant="chip"
        items={groups}
        selected={selected}
        onSelect={setChosen}
      />
      {groups
        .find((group) => group.id === selected)
        ?.parts.map((part) => (
          <RoundPart
            key={part.heading}
            view={view}
            part={part}
            rounds={rounds}
            next={waysFrom}
            arrived={arrived}
            onLeave={() => {
              setArrived(null);
            }}
          />
        ))}
    </div>
  );
}

const WIDE = "(min-width: 64rem)"; // --breakpoint-lg
// Not every environment that renders the page has matchMedia.
const wideQuery = () => ("matchMedia" in window ? window.matchMedia(WIDE) : null);
const subscribe = (change: () => void) => {
  const query = wideQuery();
  query?.addEventListener("change", change);
  return () => {
    query?.removeEventListener("change", change);
  };
};

/**
 * A knock-out with its repechage and bronze matches (BR-RES-008), round by round or as a
 * chart. Until the reader chooses, the phone shows the rounds and the web the chart.
 */
export function Bracket(props: BracketProps & ChoiceMemory) {
  const { labels } = props.view;
  const [ownChoice, setChosen] = useState<"rounds" | "chart" | null>(null);
  // The app may know an earlier choice only after the page is hydrated.
  const chosen = ownChoice ?? props.initialChoices?.view ?? null;
  const isWide = useSyncExternalStore(
    subscribe,
    () => wideQuery()?.matches ?? false,
    () => false,
  );
  const shown = chosen ?? (isWide ? "chart" : "rounds");
  return (
    <Section
      title={labels.matches}
      aside={
        <Choices
          label={labels.view}
          variant="segment"
          items={[
            { id: "rounds", label: labels.byRound },
            { id: "chart", label: labels.chart },
          ]}
          selected={shown}
          onSelect={(id) => {
            setChosen(id as "rounds" | "chart");
            props.onChoices?.({ view: id as "rounds" | "chart" });
          }}
        />
      }
    >
      <MatchLegend view={props.view} />
      {/* Before a choice both are in the page, and the style sheet shows one by width, so that a
          server-rendered page is right before any script runs. */}
      {chosen !== "chart" && (
        <div className={cx(chosen === null && "lg:hidden")}>
          <Rounds {...props} />
        </div>
      )}
      {chosen !== "rounds" && (
        <div className={cx(chosen === null && "hidden lg:block")}>
          <Chart {...props} />
        </div>
      )}
      {/* Without scripts the other rounds can't be chosen, so the phone lists every round. The
          web has the chart. */}
      <noscript>
        <div className="flex flex-col gap-4 lg:hidden">
          {groupsOf(props)
            .flatMap((group) => group.parts)
            .map((part) => (
              <RoundPart
                key={part.heading}
                view={props.view}
                part={part}
                rounds={roundNames(props.view, props.structure)}
              />
            ))}
        </div>
      </noscript>
    </Section>
  );
}
