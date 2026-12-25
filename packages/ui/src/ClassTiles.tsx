import { cx } from "./classes.ts";
import { Link } from "./Link.tsx";

export interface ClassTile {
  id: string;
  /** The class, e.g. "−34 kg". */
  label: string;
  /** What is in it, in words, e.g. "1 kilpailija". */
  detail: string;
  /** A warning in words, e.g. "Vähän kilpailijoita"; tints the tile. Never colour alone. */
  mark?: string;
  /** Where the class opens. Without one the tile is text on a grey box: nothing to open. */
  href?: string;
  /** Read before the label, for what only the layout tells, e.g. the category "P11". */
  context?: string;
}

export interface ClassTilesProps {
  /** Names the list, e.g. "P11: painoluokat". */
  label: string;
  tiles: readonly ClassTile[];
}

const PLAIN =
  "flex min-h-11 min-w-24 flex-col items-start justify-center rounded-sm border-outline px-3 py-1 text-meta wrap-anywhere hyphens-auto";

/** The weight classes of a category as a row of boxes (design-system.md §5). */
export function ClassTiles({ label, tiles }: ClassTilesProps) {
  return (
    <ul aria-label={label} className="flex min-w-0 flex-wrap gap-2">
      {tiles.map(({ id, label: title, detail, mark, href, context }) => {
        const content = (
          <>
            {context !== undefined && <span className="sr-only">{context} </span>}
            <span className="text-body font-bold">{title}</span> <span>{detail}</span>
            {mark !== undefined && <span className="font-semibold"> {mark}</span>}
          </>
        );
        return (
          <li key={id} className="flex min-w-0">
            {href === undefined ? (
              <span
                className={cx(
                  PLAIN,
                  mark === undefined
                    ? "border-line bg-surface text-muted"
                    : "border-warning-bar bg-warning-bg text-warning-fg",
                )}
              >
                {content}
              </span>
            ) : (
              <Link href={href} variant={mark === undefined ? "tile" : "tileWarning"}>
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
