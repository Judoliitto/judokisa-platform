import type { CSSProperties } from "react";
import { cx } from "../classes.ts";
import { Bracket, BracketChart, roundNames, type ChoiceMemory } from "./Bracket.tsx";
import type { ResultsLabels } from "./labels.ts";
import {
  bestOfThreeScore,
  inNumberOrder,
  isBracket,
  isPoolOrderExplained,
  mainBracket,
  matchMap,
  pick,
} from "./logic.ts";
import { MatchLegend, MatchList } from "./MatchCard.tsx";
import { CompetitorDisclosure, PlacementList } from "./Placements.tsx";
import { isVoidMatch, PoolTable, type StandingsPoints } from "./PoolTable.tsx";
import { Section, Subheading } from "./Section.tsx";
import type { ClassResultsData, ResultsMatch } from "./types.ts";
import { nameOf, type ResultsView } from "./view.ts";

export interface ClassResultsProps {
  results: ClassResultsData;
  labels: ResultsLabels;
  competitorHref: (publicPageId: string) => string;
  standingsPoints: StandingsPoints;
}

type PartProps = Pick<ClassResultsProps, "results" | "standingsPoints"> & { view: ResultsView };

/** How to read a pool table, in short lines under or beside it. */
function PoolKey({
  view,
  isTwo,
  isExplained,
}: {
  view: ResultsView;
  isTwo: boolean;
  isExplained: boolean;
}) {
  const { poolKey, orderCalculated, orderFromSource } = view.labels;
  return (
    <dl
      className={cx(
        "grid content-start gap-3 text-meta text-muted",
        isTwo ? "md:grid-cols-3 md:gap-6" : "flex-1 basis-side",
      )}
    >
      {(["cells", "points", "order"] as const).map((key) => (
        <div key={key}>
          <dt className="font-bold text-ink">{poolKey[key].term}</dt>
          <dd>{poolKey[key].text}</dd>
          {key === "order" && isTwo && <dd>{orderCalculated}</dd>}
          {key === "order" && !isExplained && (
            <dd className="font-semibold text-ink">{orderFromSource}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

function Pools({ view, results, standingsPoints }: PartProps) {
  const { labels } = view;
  const { structure } = results;
  const pools = structure.pools ?? [];
  const isTwo = structure.kind === "two_pools";
  const map = matchMap(results.matches);
  const rounds = structure.rounds ?? [];
  const names = roundNames(view, structure);
  const playoff = pick(
    rounds.flatMap((round) => round.matches),
    map,
  );
  const advanced = new Set(
    playoff.flatMap((match) => [match.blue, match.white].flatMap((ref) => ref ?? [])),
  );
  const isDrawn = isTwo && isBracket(structure, map);
  const isExplained = isTwo || pools.every((pool) => isPoolOrderExplained(pool, map));
  return (
    <>
      {playoff.length > 0 && (
        <Section title={labels.playoff}>
          {isDrawn && (
            <div className="hidden lg:block">
              <BracketChart
                view={view}
                node={mainBracket(structure, map)}
                headings={rounds.map((round) => labels.rounds[round.name] ?? round.name)}
                label={labels.playoff}
                rounds={names}
                isFinal
              />
            </div>
          )}
          <div className={isDrawn ? "flex flex-col gap-3 lg:hidden" : "flex flex-col gap-3"}>
            {rounds.toReversed().map((round) => (
              <div key={round.name} className="flex flex-col gap-2">
                <Subheading>{labels.roundGroups[round.name] ?? round.name}</Subheading>
                <MatchList
                  view={view}
                  matches={pick(round.matches, map)}
                  round={labels.rounds[round.name] ?? round.name}
                />
              </div>
            ))}
          </div>
          <MatchList
            view={view}
            matches={pick(structure.bronze ?? [], map)}
            round={labels.bronzeMatch}
          />
        </Section>
      )}
      <Section title={isTwo ? labels.pools : labels.pool}>
        {/* One pool leaves room for the key beside it on the web. */}
        <div
          className={
            isTwo ? "grid grid-cols-1 gap-6 lg:grid-cols-2" : "flex flex-wrap gap-x-10 gap-y-4"
          }
        >
          {pools.map((pool) => (
            <div
              key={pool.name}
              className={isTwo ? "flex min-w-0 flex-col gap-2" : "w-full min-w-0 lg:w-pool"}
              style={{ "--columns": pool.rows.length } as CSSProperties}
            >
              {isTwo && <Subheading>{labels.poolName(pool.name)}</Subheading>}
              <PoolTable
                view={view}
                pool={pool}
                matches={results.matches}
                standingsPoints={standingsPoints}
                {...(isTwo && { advanced })}
              />
            </div>
          ))}
          {!isTwo && <PoolKey view={view} isTwo={isTwo} isExplained={isExplained} />}
        </div>
        {isTwo && <PoolKey view={view} isTwo={isTwo} isExplained={isExplained} />}
      </Section>
      <Section title={isTwo ? labels.poolMatches : labels.matches}>
        <MatchLegend view={view} withScores />
        {pools.map((pool) => (
          <div key={pool.name} className="flex flex-col gap-2">
            {isTwo && <Subheading>{labels.poolName(pool.name)}</Subheading>}
            <MatchList
              view={view}
              matches={pick(pool.matches, map)}
              round={isTwo ? labels.poolName(pool.name) : labels.pool}
              voided={(match: ResultsMatch) => isVoidMatch(pool, match)}
            />
          </div>
        ))}
      </Section>
    </>
  );
}

function Matches(props: PartProps & ChoiceMemory) {
  const { view, results } = props;
  const { labels } = view;
  const { structure, matches } = results;
  const map = matchMap(matches);
  if (structure.kind === "knockout" && isBracket(structure, map)) {
    return (
      <Bracket
        view={view}
        matches={matches}
        structure={structure}
        initialChoices={props.initialChoices}
        onChoices={props.onChoices}
      />
    );
  }
  if ((structure.kind === "pool" || structure.kind === "two_pools") && structure.pools?.length) {
    return <Pools {...props} />;
  }
  const isBestOfThree = structure.kind === "best_of_three";
  const score = isBestOfThree ? bestOfThreeScore(results) : null;
  return (
    <Section title={labels.matches}>
      {!isBestOfThree && <p>{labels.unknownStructure}</p>}
      {score && (
        <p className="font-bold">
          {labels.bestOfThree(nameOf(view, score.ref), score.wins, score.losses)}
        </p>
      )}
      <MatchLegend view={view} withScores />
      <MatchList view={view} matches={inNumberOrder(matches)} />
      {score && matches.length === 2 && (
        <p className="text-meta text-muted">{labels.thirdNotNeeded}</p>
      )}
    </Section>
  );
}

/**
 * The results of one class: placements, then the matches as the structure says: a bracket,
 * pool tables, or a list. Without matches, as when they are not public, placements only.
 */
export function ClassResults({
  results,
  labels: allLabels,
  competitorHref,
  standingsPoints,
  initialChoices,
  onChoices,
}: ClassResultsProps & ChoiceMemory) {
  const labels =
    results.status === "finished" ? { ...allLabels, notFought: allLabels.neverFought } : allLabels;
  const view: ResultsView = { competitors: results.competitors, labels, competitorHref };
  const { placements, matches, competitors, status } = results;
  const placed = new Set(placements.map((placement) => placement.ref));
  const unplaced =
    placements.length === 0 ? [] : competitors.flatMap(({ ref }) => (placed.has(ref) ? [] : [ref]));
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {placements.length > 0 ? (
        <Section title={labels.placements}>
          <PlacementList view={view} placements={placements} isWide />
          <CompetitorDisclosure
            view={view}
            summary={labels.otherCompetitors(unplaced.length)}
            competitors={unplaced}
          />
        </Section>
      ) : (
        <p className="font-semibold">
          {status === "finished" ? labels.noResults : labels.unfinished}
        </p>
      )}
      {matches.length > 0 ? (
        <Matches
          results={results}
          view={view}
          standingsPoints={standingsPoints}
          initialChoices={initialChoices}
          onChoices={onChoices}
        />
      ) : (
        competitors.length === 1 && <p className="text-muted">{labels.singleCompetitor}</p>
      )}
    </div>
  );
}
