import { cx } from "./classes.ts";
import { Clock } from "./icons.ts";
import { CLASS_TILE, Link } from "./Link.tsx";

/**
 * What the number in a class's badge means: registered entries, too few of them, none at all,
 * or nobody registered and this many waiting.
 */
export type ClassBadgeKind = "count" | "few" | "none" | "waiting";

export interface ClassTile {
  id: string;
  /** The class without its unit, e.g. "−34", or the name of the open class. */
  weight: string;
  /** Set smaller after the weight, e.g. "kg". */
  unit?: string;
  /** Read before the weight, for what only the layout tells, e.g. the category "P11". */
  context?: string;
  /**
   * The number beside the weight, with the words a screen reader hears instead of it. Without
   * one the class is only its weight, e.g. in a draft competition, which has no entries.
   */
  badge?: { kind: ClassBadgeKind; count: number; words: string };
  /** Where the class opens. Without one there is nothing to open. */
  href?: string;
}

export interface ClassTilesProps {
  /** Names the list, e.g. "P11: painoluokat". */
  label: string;
  tiles: readonly ClassTile[];
}

const BADGE: Record<ClassBadgeKind, string> = {
  count: "bg-surface font-semibold text-ink",
  few: "bg-warning-bg font-bold text-warning-fg",
  none: "bg-neutral-bg font-regular text-muted",
  waiting: "bg-sky-50 font-semibold text-navy-600",
};

/** A class that can't be opened; one that can is a Link with variant `tile` or `tileWarning`. */
const PLAIN: Record<ClassBadgeKind, string> = {
  count: "border-line bg-bg text-navy-600",
  few: "border-warning-bar bg-bg text-navy-600",
  none: "border-line bg-surface text-muted",
  waiting: "border-sky-500 bg-bg text-navy-600",
};

/** The number in its rounded box, a clock before the number of those waiting. */
function Badge({ kind, children }: { kind: ClassBadgeKind; children: string | number }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex min-w-8 items-center justify-center gap-1 rounded-full px-2 py-1 text-meta",
        BADGE[kind],
      )}
    >
      {kind === "waiting" && <Clock className="size-4" />}
      {children}
    </span>
  );
}

interface WeightProps {
  weight: string;
  unit: string | undefined;
  isMuted: boolean;
}

function Weight({ weight, unit, isMuted }: WeightProps) {
  return (
    <span className={isMuted ? "font-regular" : "font-bold"}>
      {weight}
      {unit !== undefined && <span className="text-label"> {unit}</span>}
    </span>
  );
}

/** The weight classes of a category as a row of badges (design-system.md §5). */
export function ClassTiles({ label, tiles }: ClassTilesProps) {
  return (
    <ul aria-label={label} className="flex min-w-0 flex-wrap gap-2">
      {tiles.map(({ id, weight, unit, context, badge, href }) => {
        const content = badge ? (
          <>
            {/* One sentence for a screen reader, in place of the weight and the number. */}
            <span className="sr-only">
              {`${[context, weight, unit].filter(Boolean).join(" ")}, ${badge.words}`}
            </span>
            <span aria-hidden="true">
              <Weight weight={weight} unit={unit} isMuted={badge.kind === "none"} />
            </span>
            <Badge kind={badge.kind}>{badge.count}</Badge>
          </>
        ) : (
          <>
            {context !== undefined && <span className="sr-only">{context} </span>}
            <Weight weight={weight} unit={unit} isMuted={false} />
          </>
        );
        return (
          <li key={id} className="flex min-w-0">
            {href === undefined ? (
              <span
                className={cx(
                  CLASS_TILE,
                  badge ? PLAIN[badge.kind] : "border-line bg-surface pr-3 text-ink",
                )}
              >
                {content}
              </span>
            ) : (
              <Link href={href} variant={badge?.kind === "few" ? "tileWarning" : "tile"}>
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface ClassLegendItem {
  /** A sample of what is explained: a number's badge, with a weight before it if one is given. */
  sample: { kind: ClassBadgeKind; count: string; weight?: string; unit?: string };
  /** What it means, in words. */
  text: string;
}

export interface ClassLegendProps {
  /** Names the list, e.g. "Selite". */
  label: string;
  items: readonly ClassLegendItem[];
}

/** What the badges of ClassTiles mean, once above them. Screen readers hear the texts only. */
export function ClassLegend({ label, items }: ClassLegendProps) {
  return (
    <ul
      aria-label={label}
      className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2 rounded-sm border border-line px-4 py-2 text-meta"
    >
      {items.map(({ sample: { kind, count, weight, unit }, text }) => (
        <li key={text} className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className={cx(
              "inline-flex items-center gap-1",
              weight !== undefined && "rounded-full border-outline border-line pl-2 text-navy-600",
            )}
          >
            {weight !== undefined && <Weight weight={weight} unit={unit} isMuted={false} />}
            <Badge kind={kind}>{count}</Badge>
          </span>
          <span className="min-w-0 wrap-anywhere">{text}</span>
        </li>
      ))}
    </ul>
  );
}
