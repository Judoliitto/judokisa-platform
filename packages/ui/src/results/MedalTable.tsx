import { Medal } from "../Medal.tsx";

export interface MedalTableRow {
  rank: number;
  name: string;
  gold: number;
  silver: number;
  bronze: number;
}

export interface MedalTableLabels {
  /** Names the table, e.g. "Mitalit seuroittain". */
  caption: string;
  rank: string;
  club: string;
  total: string;
  /** The total's heading where there is little room, e.g. "Yht.". */
  totalShort: string;
  /** A medal's name, e.g. "1. sija". */
  place: (position: number) => string;
}

export interface MedalTableProps {
  rows: readonly MedalTableRow[];
  labels: MedalTableLabels;
}

const PLACES = [1, 2, 3] as const;
const countsOf = (row: MedalTableRow) => [row.gold, row.silver, row.bronze] as const;
const totalOf = (row: MedalTableRow) => row.gold + row.silver + row.bronze;

const HEAD = "border-b border-border px-1 py-2 text-label font-bold text-muted";
const CELL = "border-b border-line px-1 py-2 text-center align-middle tabular-nums";

/**
 * Medals per club, in the order given. With very large text a narrow phone has no room for the
 * columns: the same as a list.
 */
export function MedalTable({ rows, labels }: MedalTableProps) {
  return (
    <div className="@container min-w-0 lg:w-2/3">
      <ul aria-label={labels.caption} className="@table:hidden">
        {rows.map((row) => (
          <li key={row.name} className="border-b border-line py-2 wrap-anywhere hyphens-auto">
            <p className="font-semibold">
              {row.rank}. {row.name}
            </p>
            {PLACES.map((place, index) => (
              <p key={place} className="flex items-center gap-2">
                <Medal place={place} label={labels.place(place)} />
                {countsOf(row)[index]}
              </p>
            ))}
            <p className="font-bold">
              {labels.total} {totalOf(row)}
            </p>
          </li>
        ))}
      </ul>
      <table className="hidden w-full table-fixed border-collapse text-meta @table:table lg:text-body">
        <caption className="sr-only">{labels.caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={`${HEAD} w-8 text-left lg:w-14`}>
              <span className="sr-only">{labels.rank}</span>
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              {labels.club}
            </th>
            {PLACES.map((place) => (
              <th key={place} scope="col" className={`${HEAD} w-10 text-center lg:w-14`}>
                <Medal place={place} label={labels.place(place)} />
              </th>
            ))}
            <th scope="col" className={`${HEAD} w-12 text-center lg:w-24`}>
              <span aria-hidden="true" className="lg:hidden">
                {labels.totalShort}
              </span>
              <span className="sr-only lg:not-sr-only">{labels.total}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td className="border-b border-line py-2 font-bold tabular-nums">{row.rank}.</td>
              <th
                scope="row"
                className="border-b border-line py-2 pr-1 text-left font-semibold wrap-anywhere hyphens-auto"
              >
                {row.name}
              </th>
              {PLACES.map((place, index) => (
                <td key={place} className={CELL}>
                  {countsOf(row)[index]}
                </td>
              ))}
              <td className={`${CELL} font-bold`}>{totalOf(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
