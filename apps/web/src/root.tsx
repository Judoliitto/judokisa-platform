import { useRouteLoaderData } from "react-router";
import { webConfig } from "./lib/config.server";
import type { ReactNode } from "react";
import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
  useLocation,
} from "react-router";
import { IntlProvider, useTranslations } from "use-intl";
import { AppShell } from "./components/AppShell";
import { ErrorPage } from "./components/ErrorPage";
import { TIME_ZONE, localeFromPath } from "./i18n/locale";
import { loadTexts, messagesFor, textUrls } from "./i18n/texts";
import type { Route } from "./+types/root";
import styles from "./app.css?url";
import keptFonts from "./kept-fonts.js?url&no-inline";

export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: styles },
  // A neutral icon until the federation logo is settled (Q92); also stops the /favicon.ico 404.
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
];

export function loader() {
  return { canSignIn: webConfig.mockSignIn, testSite: webConfig.testSite };
}

// A page that needs texts of another language or group gets them before it is drawn.
export const clientMiddleware: Route.ClientMiddlewareFunction[] = [
  async ({ url }) => {
    try {
      await loadTexts(url.pathname);
    } catch {
      // Loading the whole page is the way left to show its texts.
      window.location.assign(url);
      await new Promise(() => undefined);
    }
  },
];

/** What a page sets on the error it throws, e.g. its 404: the error page is drawn here. */
export function headers({ errorHeaders }: Route.HeadersArgs) {
  return errorHeaders ?? new Headers();
}

export function Layout({ children }: { children: ReactNode }) {
  // The language comes from the address, so the error page is translated too.
  const { pathname } = useLocation();
  const locale = localeFromPath(pathname);
  const site = useRouteLoaderData<typeof loader>("root");
  const testSite = site?.testSite ?? false;
  return (
    // `data-fonts` may be there before React is (kept-fonts.js).
    <html lang={locale} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        {testSite && <meta name="robots" content="noindex, nofollow" />}
        <Meta />
        {/* Before the style sheet, which it would otherwise wait for, and before the first paint. */}
        <script src={keptFonts} />
        <Links />
        {textUrls(pathname).map((href) => (
          <link key={href} rel="preload" as="fetch" crossOrigin="anonymous" href={href} />
        ))}
      </head>
      <body>
        <IntlProvider locale={locale} messages={messagesFor(locale)} timeZone={TIME_ZONE}>
          <AppShell canSignIn={site?.canSignIn ?? false} testSite={testSite}>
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
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const title = notFound ? t("notFoundTitle") : t("unexpectedTitle");

  return <ErrorPage title={title} text={notFound ? t("notFoundText") : t("unexpectedText")} />;
}
