import { Outlet, data, redirect } from "react-router";
import { DEFAULT_LOCALE, isLocale } from "../i18n/locale";
import type { Route } from "./+types/locale";

// Checks the optional language segment. Finnish has no prefix, so "/fi/..." goes to
// "/..."; any other first segment is not a language and, for now, not a page.
export function loader({ params, request }: Route.LoaderArgs) {
  if (params.lang === undefined || params.lang === "en") return null;
  if (params.lang === DEFAULT_LOCALE) {
    const url = new URL(request.url);
    throw redirect((url.pathname.slice(3) || "/") + url.search, 301);
  }
  if (!isLocale(params.lang)) throw data(null, { status: 404 });
  return null;
}

export default function LocaleLayout() {
  return <Outlet />;
}
