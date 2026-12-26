import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { Button } from "./Button.tsx";
import { Checkbox } from "./Checkbox.tsx";
import { cx } from "./classes.ts";
import { Select, type SelectOption } from "./Select.tsx";
import { SelectionBar } from "./SelectionBar.tsx";
import { TextField } from "./TextField.tsx";

export type SortDirection = "ascending" | "descending";

export interface FilterTableSort {
  column: string;
  direction: SortDirection;
}

/** The chosen value of each filter, by its key; a filter that shows everything is left out. */
export type FilterTableChoices = Readonly<Record<string, string>>;

export interface FilterTableColumn<Row> {
  key: string;
  /** The column's heading, also its name in the phone's sort choice. */
  header: string;
  /** Keeps the heading for screen readers only, e.g. of a column of row actions. */
  isHeaderHidden?: boolean;
  /** This column's cell names its row. */
  isRowHeader?: boolean;
  /** The cell stays on one line, e.g. a category with its weight class. */
  noWrap?: boolean;
  cell: (row: Row) => ReactNode;
  /** Ascending order. A column without it, e.g. row actions, doesn't sort. */
  compare?: (a: Row, b: Row) => number;
}

export interface FilterTableFilter<Row> {
  key: string;
  label: string;
  /** The first choice, which filters nothing, e.g. "Kaikki seurat". */
  allLabel: string;
  /**
   * The other choices, never with the value "". A function when they depend on the filters before
   * this one, e.g. the weight classes of the chosen category. A choice that is no longer among
   * them is dropped.
   */
  options: readonly SelectOption[] | ((chosen: FilterTableChoices) => readonly SelectOption[]);
  matches: (row: Row, value: string) => boolean;
}

/**
 * Which rows the table is about, e.g. the registered or the waiting ones. The screen gives the
 * rows and columns of the chosen value.
 */
export interface FilterTableView {
  label: string;
  value: string;
  options: readonly SelectOption[];
  /**
   * Another value was chosen. The filters are cleared and the order starts from the one returned;
   * the typed search stays.
   */
  onChange: (value: string) => FilterTableSort;
}

/**
 * A row below lg: a first line with `title` and `titleEnd`, a second with `detail` and
 * `detailEnd`, and under them `extra`, e.g. chips and row actions.
 */
export interface FilterTableItem {
  title: ReactNode;
  titleEnd?: ReactNode;
  detail?: ReactNode;
  detailEnd?: ReactNode;
  extra?: ReactNode;
}

/**
 * Choosing rows to act on. The screen holds the chosen keys, so that they outlast the table, and
 * leaves out the ones whose row is gone or no longer selectable. They stay chosen while filters,
 * the search or the order change; "Select all" is about the rows shown.
 */
export interface FilterTableSelection<Row> {
  /** The `rowKey`s of the chosen rows. */
  selected: ReadonlySet<string>;
  onChange: (selected: ReadonlySet<string>) => void;
  isSelectable: (row: Row) => boolean;
  /** Buttons in the bar of the selection, for a navy surface. */
  actions?: ReactNode;
  labels: {
    /** Names a row's checkbox. */
    row: (row: Row) => string;
    /** The box that selects the `count` selectable rows shown. */
    all: (count: number) => string;
    /** Names the bar of the selection. */
    bar: string;
    /** "3 selected". */
    selected: (count: number) => ReactNode;
    /** How many of the chosen rows the filters and the search hide. */
    hidden: (count: number) => ReactNode;
    clear: string;
  };
}

/** What the reader has chosen on a table. */
export interface FilterTableState {
  chosen: FilterTableChoices;
  query: string;
  sort: FilterTableSort;
}

export interface FilterTableProps<Row> {
  /** Names the table and the list. Read by screen readers, not shown. */
  caption: string;
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** The first choice: on the phone above the search, not behind the filter button. */
  view?: FilterTableView;
  /** Narrower cells, for a table with many columns. */
  isDense?: boolean;
  columns: readonly FilterTableColumn<Row>[];
  item: (row: Row) => FilterTableItem;
  filters: readonly FilterTableFilter<Row>[];
  /** The search box: a row matches when `text` has every word of what is typed. */
  search: { label: string; text: (row: Row) => string };
  initialSort: FilterTableSort;
  /**
   * What the filters show at first, e.g. from the page's address, and again whenever it changes,
   * as on Back. The typed search and the order stay. A value that its filter doesn't offer is
   * ignored.
   */
  givenChoices?: FilterTableChoices;
  /** The filters, the search and the order at first, e.g. as the reader left them. */
  initialState?: FilterTableState | undefined;
  /** Every change of them, for the caller to remember. */
  onStateChange?: ((state: FilterTableState) => void) | undefined;
  /** Adds a checkbox to each selectable row. Without one selectable row there are none. */
  selection?: FilterTableSelection<Row>;
  /** The order of rows that the sorted column leaves equal, in both directions. */
  tieBreak: (a: Row, b: Row) => number;
  /** The line above the rows: how many are shown. Announced when it changes. */
  summary: (shown: number, isFiltered: boolean, chosen: FilterTableChoices) => ReactNode;
  labels: {
    /** The phone's choice of order. */
    sort: string;
    /** The phone's button that opens the filters and the order. */
    filterAndSort: string;
    clear: string;
    noMatches: string;
  };
}

const ARROWS: Record<SortDirection, string> = { ascending: "↑", descending: "↓" };

/** The values that their filter offers, given the ones before it. */
function offered<Row>(
  filters: readonly FilterTableFilter<Row>[],
  wanted: FilterTableChoices,
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const filter of filters) {
    const options =
      typeof filter.options === "function" ? filter.options({ ...kept }) : filter.options;
    const value = wanted[filter.key];
    if (value && options.some((option) => option.value === value)) kept[filter.key] = value;
  }
  return kept;
}

/**
 * Tells styles.css how tall the sticky headings are, so that a focused control in a row scrolls
 * clear of them too (WCAG 2.4.11). They wrap with long headings and large text.
 */
function measureHeadings(head: HTMLTableSectionElement) {
  const table = head.parentElement;
  const measure = () => {
    table?.style.setProperty("--table-head-height", `${String(head.offsetHeight)}px`);
  };
  measure();
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
  observer?.observe(head);
  // Always a cleanup: without one React would call this again with null.
  return () => {
    observer?.disconnect();
  };
}

/**
 * A filterable, sortable table (design-system.md §5): from lg a table whose headings sort, below
 * it a list of two lines per row, with the filters and the order behind one button. All rows are
 * in the server-rendered page; the browser filters and sorts them.
 */
export function FilterTable<Row>({
  caption,
  rows,
  rowKey,
  view,
  isDense = false,
  columns,
  item,
  filters,
  search,
  initialSort,
  givenChoices = {},
  initialState,
  onStateChange,
  selection,
  tieBreak,
  summary,
  labels,
}: FilterTableProps<Row>) {
  const [chosen, setChosen] = useState<FilterTableChoices>(() =>
    offered(filters, initialState?.chosen ?? givenChoices),
  );
  // Compared by value: the caller makes a new object on every render.
  const given = JSON.stringify(givenChoices);
  const [followed, setFollowed] = useState(given);
  if (given !== followed) {
    setFollowed(given);
    setChosen(offered(filters, givenChoices));
  }
  const [query, setQuery] = useState(initialState?.query ?? "");
  const [sort, setSort] = useState(initialState?.sort ?? initialSort);
  useEffect(() => {
    onStateChange?.({ chosen, query, sort });
  }, [chosen, query, sort, onStateChange]);
  const [isOpen, setOpen] = useState(false);
  const panelId = useId();
  const status = useRef<HTMLSpanElement>(null);

  // Each filter's choices, and of the chosen values the ones still among them.
  const choices: Record<string, string> = {};
  const fields = filters.map((filter) => {
    const options =
      typeof filter.options === "function" ? filter.options({ ...choices }) : filter.options;
    const value = chosen[filter.key];
    if (value !== undefined && options.some((option) => option.value === value)) {
      choices[filter.key] = value;
    }
    return { filter, options };
  });
  const active = Object.keys(choices).length;
  const words = query.toLocaleLowerCase("fi").split(/\s+/).filter(Boolean);
  const isFiltered = active > 0 || words.length > 0;

  const compare = columns.find((column) => column.key === sort.column)?.compare;
  const sign = sort.direction === "ascending" ? 1 : -1;
  const shown = rows
    .filter(
      (row) =>
        filters.every((filter) => {
          const value = choices[filter.key];
          return value === undefined || filter.matches(row, value);
        }) && words.every((word) => search.text(row).toLocaleLowerCase("fi").includes(word)),
    )
    .sort((a, b) => sign * (compare?.(a, b) ?? 0) || tieBreak(a, b));

  const choose = (key: string, value: string) => {
    // Choosing again what a later filter depends on drops that filter's choice for good.
    setChosen(offered(filters, { ...choices, [key]: value }));
  };
  const clear = () => {
    setChosen({});
    setQuery("");
    // The button goes away with the filters, so the count takes the focus.
    status.current?.focus();
  };

  const hasSelection = selection !== undefined && rows.some(selection.isSelectable);
  const selectable = selection ? shown.filter(selection.isSelectable).map(rowKey) : [];
  const chosenShown = selectable.filter((key) => selection?.selected.has(key)).length;
  const chosenCount = selection?.selected.size ?? 0;

  const select = (keys: readonly string[], isSelected: boolean) => {
    const next = new Set(selection?.selected);
    for (const key of keys) {
      if (isSelected) next.add(key);
      else next.delete(key);
    }
    selection?.onChange(next);
  };
  const selectAll = (isLabelHidden: boolean) =>
    selection && (
      <Checkbox
        label={selection.labels.all(selectable.length)}
        isLabelHidden={isLabelHidden}
        isSelected={selectable.length > 0 && chosenShown === selectable.length}
        isIndeterminate={chosenShown > 0 && chosenShown < selectable.length}
        isDisabled={selectable.length === 0}
        onChange={(isSelected) => {
          select(selectable, isSelected);
        }}
      />
    );
  const rowBox = (row: Row) =>
    selection?.isSelectable(row) && (
      <Checkbox
        label={selection.labels.row(row)}
        isLabelHidden
        isSelected={selection.selected.has(rowKey(row))}
        onChange={(isSelected) => {
          select([rowKey(row)], isSelected);
        }}
      />
    );
  const isChosen = (row: Row) => selection?.selected.has(rowKey(row)) === true;

  const searchField = (
    <TextField label={search.label} type="search" value={query} onChange={setQuery} />
  );
  const viewField = view && (
    <Select
      name="view"
      label={view.label}
      value={view.value}
      onChange={(value) => {
        setChosen({});
        setSort(view.onChange(value));
      }}
      options={view.options}
    />
  );
  const padding = isDense ? "px-2" : "px-3";
  const sortOptions = columns.flatMap((column) =>
    column.compare
      ? (["ascending", "descending"] as const).map((direction) => ({
          value: `${column.key}:${direction}`,
          label: `${column.header} ${ARROWS[direction]}`,
        }))
      : [],
  );

  return (
    <div className="flex flex-col gap-3">
      {viewField && <div className="lg:hidden">{viewField}</div>}
      <div className="flex flex-wrap items-end gap-3 lg:hidden">
        <div className="min-w-0 grow basis-line-part">{searchField}</div>
        <Button
          variant="secondary"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onPress={() => {
            setOpen(!isOpen);
          }}
        >
          {active > 0 ? `${labels.filterAndSort} (${String(active)})` : labels.filterAndSort}
        </Button>
      </div>
      <div
        id={panelId}
        className={cx(
          "gap-3 lg:grid",
          // With the view and many filters one row is too narrow for the choices' texts.
          view ? "lg:grid-cols-3" : "lg:auto-cols-fr lg:grid-flow-col",
          isOpen ? "grid" : "hidden",
        )}
      >
        {viewField && <div className="hidden lg:block">{viewField}</div>}
        {fields.map(({ filter, options }) => (
          <Select
            key={filter.key}
            name={filter.key}
            label={filter.label}
            value={choices[filter.key] ?? ""}
            onChange={(value) => {
              choose(filter.key, value);
            }}
            options={[{ value: "", label: filter.allLabel }, ...options]}
          />
        ))}
        <div className="hidden lg:block">{searchField}</div>
        <div className="lg:hidden">
          <Select
            name="sort"
            label={labels.sort}
            value={`${sort.column}:${sort.direction}`}
            onChange={(value) => {
              const [column = "", direction] = value.split(":");
              setSort({
                column,
                direction: direction === "descending" ? "descending" : "ascending",
              });
            }}
            options={sortOptions}
          />
        </div>
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-x-4 text-body lg:text-meta">
        <span ref={status} role="status" tabIndex={-1}>
          {summary(shown.length, isFiltered, choices)}
        </span>
        {isFiltered && (
          <Button variant="text" onPress={clear}>
            {labels.clear}
          </Button>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="rounded-sm bg-surface p-6">{labels.noMatches}</p>
      ) : (
        <>
          <table data-sticky-headings className="hidden w-full border-collapse text-meta lg:table">
            <caption className="sr-only">{caption}</caption>
            <thead ref={measureHeadings}>
              <tr>
                {hasSelection && (
                  <td className="sticky top-0 z-1 w-11 bg-bg p-0 align-bottom shadow-heading tall:top-(--tab-nav-height,3.5rem)">
                    {selectAll(true)}
                  </td>
                )}
                {columns.map((column) => {
                  const isSorted = column.key === sort.column;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      {...(isSorted && { "aria-sort": sort.direction })}
                      // Sticks under the page's tab bar, however tall it is (TabNav; 56 px on
                      // the web before it is measured), or at the top of a low window, where the
                      // bar scrolls away.
                      className={cx(
                        "sticky top-0 z-1 p-0 text-left align-bottom shadow-heading tall:top-(--tab-nav-height,3.5rem)",
                        isSorted ? "bg-sky-50 text-navy-600" : "bg-bg text-muted",
                      )}
                    >
                      {column.compare ? (
                        <AriaButton
                          onPress={() => {
                            setSort({
                              column: column.key,
                              direction:
                                isSorted && sort.direction === "ascending"
                                  ? "descending"
                                  : "ascending",
                            });
                          }}
                          className={cx(
                            "flex min-h-11 w-full cursor-pointer items-center gap-1 text-left text-label font-bold tracking-wide uppercase data-hovered:text-navy-600",
                            padding,
                          )}
                        >
                          <span className={cx(column.isHeaderHidden && "sr-only")}>
                            {column.header}
                          </span>
                          <span aria-hidden="true">
                            {isSorted ? (sort.direction === "ascending" ? "▲" : "▼") : "↕"}
                          </span>
                        </AriaButton>
                      ) : (
                        <span
                          className={cx(
                            "flex min-h-11 items-center text-label font-bold tracking-wide uppercase",
                            padding,
                            column.isHeaderHidden && "sr-only",
                          )}
                        >
                          {column.header}
                        </span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={rowKey(row)} className={isChosen(row) ? "bg-sky-50" : "hover:bg-surface"}>
                  {hasSelection && (
                    <td className="border-b border-line align-middle">{rowBox(row)}</td>
                  )}
                  {columns.map((column) => {
                    const Cell = column.isRowHeader ? "th" : "td";
                    return (
                      <Cell
                        key={column.key}
                        {...(column.isRowHeader && { scope: "row" })}
                        className={cx(
                          "border-b border-line py-2 text-left align-middle",
                          padding,
                          column.isRowHeader ? "font-bold" : "font-regular",
                          column.noWrap && "whitespace-nowrap",
                        )}
                      >
                        {column.cell(row)}
                      </Cell>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {hasSelection && <div className="font-semibold lg:hidden">{selectAll(false)}</div>}
          <ul aria-label={caption} className="border-t-2 border-line lg:hidden">
            {shown.map((row) => {
              const { title, titleEnd, detail, detailEnd, extra } = item(row);
              const lines = (
                <>
                  <div className="flex flex-wrap items-baseline gap-x-3 text-athlete font-bold">
                    <div className="min-w-0 grow basis-line-part wrap-anywhere">{title}</div>
                    <div className="text-navy-600">{titleEnd}</div>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-3 text-body">
                    <div className="min-w-0 grow basis-line-part wrap-anywhere">{detail}</div>
                    <div>{detailEnd}</div>
                  </div>
                  {extra && <div className="flex flex-wrap items-center gap-2 pt-2">{extra}</div>}
                </>
              );
              return (
                <li
                  key={rowKey(row)}
                  className={cx("border-b border-line py-2", isChosen(row) && "bg-sky-50")}
                >
                  {hasSelection ? (
                    <div className="flex flex-wrap items-start gap-x-1">
                      {/* With large text on a narrow phone the lines go under the box. */}
                      {/* As wide without a box, so that the lines stay aligned. */}
                      <div className="-mt-2 w-11 shrink-0">{rowBox(row)}</div>
                      <div className="min-w-0 grow basis-line-part">{lines}</div>
                    </div>
                  ) : (
                    lines
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {selection && (
        <SelectionBar
          label={selection.labels.bar}
          count={chosenCount}
          selected={selection.labels.selected(chosenCount)}
          hidden={
            chosenCount > chosenShown
              ? selection.labels.hidden(chosenCount - chosenShown)
              : undefined
          }
          clearLabel={selection.labels.clear}
          actions={selection.actions}
          onClear={() => {
            selection.onChange(new Set());
            // The bar goes away, so the count of rows takes the focus.
            status.current?.focus();
          }}
        />
      )}
    </div>
  );
}
