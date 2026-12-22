/** An ISO date in a text. Finnish dates are D.M.YYYY (§4.15). */
export const day = (iso: string, locale: "fi-FI" | "en-GB") =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: locale === "fi-FI" ? "short" : "long",
    timeZone: "UTC",
  }).format(new Date(iso));
