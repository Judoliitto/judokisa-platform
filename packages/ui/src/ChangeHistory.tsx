import { cx } from "./classes.ts";
import { Table } from "./Table.tsx";

export interface ChangeHistoryEntry {
  id: string;
  /** When, as shown, e.g. "14.9.2026 klo 10.02". */
  time: string;
  /** Who did it. */
  actor: string;
  /** What was done or which detail changed, e.g. "Etunimi". */
  what: string;
  /**
   * The old and new value of a change. Without them the entry is an event that changed nothing,
   * such as opening the page, and is shown quieter.
   */
  values?: {
    before: string;
    after: string;
    /** The values aren't kept: both texts say so. */
    isNotStored?: boolean;
  };
}

export interface ChangeHistoryProps {
  /** Names the table. Read by screen readers, not shown. */
  caption: string;
  /** The column headings, from the message catalogue. */
  labels: { time: string; actor: string; what: string; before: string; after: string };
  /** In the order shown, the newest first. */
  entries: readonly ChangeHistoryEntry[];
  /** Said in the table's place when there are no entries. */
  emptyText: string;
}

/**
 * A change history (design-system.md §5): from lg a table of when, who, what, before and after;
 * below it a list, what first.
 */
export function ChangeHistory({ caption, labels, entries, emptyText }: ChangeHistoryProps) {
  if (entries.length === 0) return <p className="text-muted">{emptyText}</p>;
  return (
    <Table
      caption={caption}
      from="lg"
      isTopAligned
      columns={[
        { key: "time", header: labels.time },
        { key: "actor", header: labels.actor },
        { key: "what", header: labels.what, isRowHeader: true },
        { key: "before", header: labels.before },
        { key: "after", header: labels.after },
      ]}
      rows={entries.map(({ id, time, actor, what, values }) => {
        const quiet = values?.isNotStored === true;
        const value = (text: string | undefined, muted: boolean) => (
          <span className={cx("wrap-anywhere", muted && "text-muted")}>{text}</span>
        );
        const event = (
          <span
            className={cx(
              "wrap-anywhere hyphens-auto",
              values ? "font-bold" : "font-regular text-muted",
            )}
          >
            {what}
          </span>
        );
        return {
          id,
          cells: {
            time,
            actor,
            what: event,
            before: value(values?.before, true),
            after: value(values?.after, quiet),
          },
          phone: (
            <>
              <p>{event}</p>
              <p className="text-meta text-muted">
                {time} · {actor}
              </p>
              {values && (
                <dl className="flex flex-col text-meta">
                  <div className="flex gap-3">
                    <dt className="shrink-0 basis-16 text-muted">{labels.before}</dt>
                    <dd className="min-w-0">{value(values.before, quiet)}</dd>
                  </div>
                  <div className="flex gap-3">
                    <dt className="shrink-0 basis-16 text-muted">{labels.after}</dt>
                    <dd className="min-w-0">{value(values.after, quiet)}</dd>
                  </div>
                </dl>
              )}
            </>
          ),
        };
      })}
    />
  );
}
