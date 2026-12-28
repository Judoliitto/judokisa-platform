import type { ReactNode } from "react";
import { cx } from "./classes.ts";

export interface TableColumn {
  key: string;
  /** The column's heading, from the message catalogue. */
  header: string;
  /** Keeps the heading for screen readers only, e.g. of an actions column. */
  isHeaderHidden?: boolean;
  /** This column's cell names its row. */
  isRowHeader?: boolean;
  /** end: numbers. */
  align?: "start" | "end";
}

export interface TableRow {
  id: string;
  /** The cells by column key. */
  cells: Readonly<Record<string, ReactNode>>;
  /** The row on the phone, in place of its cells under one another. Says what they say. */
  phone?: ReactNode;
}

export interface TableProps {
  /** Names the table. Read by screen readers, not shown. */
  caption: string;
  columns: readonly TableColumn[];
  rows: readonly TableRow[];
  /** Where the table takes the list's place. lg: for a table of many or long columns. */
  from?: "md" | "lg";
  /** Cells line up at the top, for cells of several lines. */
  isTopAligned?: boolean;
}

/**
 * A table (design-system.md §5): a table from md or lg, and the same rows as a list below it,
 * where the columns would not fit. Only one of the two is shown, and read, at a time.
 */
export function Table({ caption, columns, rows, from = "md", isTopAligned = false }: TableProps) {
  return (
    <>
      <table
        className={cx(
          "hidden w-full border-collapse text-meta",
          from === "lg" ? "lg:table" : "md:table",
        )}
      >
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cx(
                  "border-b-2 border-line px-3 py-2 text-label font-bold tracking-wide text-muted uppercase",
                  column.align === "end" ? "text-right" : "text-left",
                )}
              >
                <span className={cx(column.isHeaderHidden && "sr-only")}>{column.header}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => {
                const Cell = column.isRowHeader ? "th" : "td";
                return (
                  <Cell
                    key={column.key}
                    {...(column.isRowHeader && { scope: "row" })}
                    className={cx(
                      "border-b border-line px-3 py-2",
                      isTopAligned ? "align-top" : "align-middle",
                      column.align === "end" ? "text-right tabular-nums" : "text-left",
                      column.isRowHeader ? "font-bold" : "font-regular",
                    )}
                  >
                    {row.cells[column.key]}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul aria-label={caption} className={from === "lg" ? "lg:hidden" : "md:hidden"}>
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-1 border-b border-line py-3">
            {row.phone ?? (
              <>
                {columns
                  .filter((column) => column.isRowHeader)
                  .map((column) => (
                    <div key={column.key} className="font-bold">
                      {row.cells[column.key]}
                    </div>
                  ))}
                <dl className="flex flex-col gap-1 text-meta">
                  {columns
                    .filter((column) => !column.isRowHeader)
                    .map((column) => (
                      <div key={column.key} className="flex flex-wrap items-center gap-x-2">
                        <dt className={cx("text-muted", column.isHeaderHidden && "sr-only")}>
                          {column.header}
                        </dt>
                        <dd className="min-w-0">{row.cells[column.key]}</dd>
                      </div>
                    ))}
                </dl>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
