/**
 * The date of `info.json` as YYYY-MM-DD, or null. It is typed by hand or in one of JudoShiai's
 * date formats: a date with slashes counts only when it can be read in one way.
 */
export function readDate(text: string): string | null {
  const parts = /^(\d{1,4})([-./])(\d{1,2})\2(\d{1,4})$/.exec(text);
  if (!parts) return null;
  const [, a = "", separator, b = "", c = ""] = parts;
  const orders =
    a.length === 4
      ? separator === "/"
        ? [
            [a, b, c],
            [a, c, b],
          ]
        : [[a, b, c]]
      : separator === "/"
        ? [
            [c, b, a],
            [c, a, b],
          ]
        : separator === "."
          ? [[c, b, a]]
          : [];
  const dates = new Set(orders.flatMap(([year, month, day]) => toDate(year, month, day) ?? []));
  const [date] = dates;
  return dates.size === 1 && date !== undefined ? date : null;
}

function toDate(year = "", month = "", day = ""): string | null {
  const full = year.length === 2 ? `20${year}` : year;
  if (full.length !== 4 || month.length > 2 || day.length > 2) return null;
  const date = `${full}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const time = Date.parse(`${date}T00:00:00Z`);
  // A day that isn't in the month is refused or moves to the next one.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date) ? date : null;
}
