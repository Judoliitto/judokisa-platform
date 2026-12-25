import { useRouteLoaderData } from "react-router";
import { webConfig } from "./lib/config.server";
import type { ReactNode } from "react";
import { Link } from "@judokisa/ui";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
  useLocation,
} from "react-router";
import { IntlProvider, useLocale, useTranslations } from "use-intl";
import { AppShell } from "./components/AppShell";
import { MESSAGES, TIME_ZONE, localeFromPath, pathInLocale } from "./i18n/locale";
import type { Route } from "./+types/root";
import styles from "./app.css?url";

export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: styles },
  // A neutral icon until the federation logo is settled (Q92); also stops the /favicon.ico 404.
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
];

export function loader() {
  return { local: webConfig.environment === "local" };
}

/** What a page sets on the error it throws, e.g. its 404: the error page is drawn here. */
export function headers({ errorHeaders }: Route.HeadersArgs) {
  return errorHeaders ?? new Headers();
}

export function Layout({ children }: { children: ReactNode }) {
  // The language comes from the address, so the error page is translated too.
  const locale = localeFromPath(useLocation().pathname);
  return (
    <html lang={locale}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <Meta />
        <Links />
      </head>
      <body>
        <IntlProvider locale={locale} messages={MESSAGES[locale]} timeZone={TIME_ZONE}>
          <AppShell local={useRouteLoaderData<typeof loader>("root")?.local ?? false}>
            {children}
          </AppShell>
        </IntlProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const t = useTranslations("error");
  const locale = useLocale();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const title = notFound ? t("notFoundTitle") : t("unexpectedTitle");

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-10 lg:px-10">
      <title>{title}</title>
      <h1 className="text-section font-bold text-navy-600 uppercase italic">{title}</h1>
      <p>{notFound ? t("notFoundText") : t("unexpectedText")}</p>
      <p>
        <Link href={pathInLocale("/", locale)}>{t("backHome")}</Link>
      </p>
    </div>
  );
}
