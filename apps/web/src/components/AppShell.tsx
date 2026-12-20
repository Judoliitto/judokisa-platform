import { SessionContext, type Session } from "../lib/session";
import { useState, type ReactNode } from "react";
import { useHref, useLocation, useNavigate } from "react-router";
import { Link, PageShell, RouterProvider } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { languageSwitchHref, pathInLocale } from "../i18n/locale";

/**
 * The site's page frame around every page, error pages included. Links in
 * packages/ui navigate on the client through React Router (RouterProvider).
 */
export function AppShell({ children, local }: { children: ReactNode; local: boolean }) {
  const [session, signedIn] = useState<Session | null>(null);
  const t = useTranslations();
  const locale = useLocale();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const other = locale === "fi" ? "en" : "fi";
  const home = pathInLocale("/", locale);
  const clubs = pathInLocale("/seurat", locale);

  return (
    <RouterProvider navigate={(path) => void navigate(path)} useHref={useHref}>
      <PageShell
        skipLinkLabel={t("common.skipToContent")}
        home={{ href: home, label: t("common.homeLink") }}
        navLabel={t("common.mainNav")}
        nav={
          <>
            <Link
              variant="nav"
              href={home}
              {...(pathname === home
                ? { "aria-current": "page" }
                : pathname.startsWith(pathInLocale("/kilpailut/", locale))
                  ? { "aria-current": "true" }
                  : {})}
            >
              {t("nav.competitions")}
            </Link>
            <Link
              variant="nav"
              href={clubs}
              {...(pathname === clubs ? { "aria-current": "page" } : {})}
            >
              {t("nav.clubs")}
            </Link>
          </>
        }
        actions={
          <>
            <Link
              variant="header"
              href={languageSwitchHref({ pathname, search }, other)}
              lang={other}
              hrefLang={other}
            >
              {t("common.languageSwitchShort")}
              <span className="sr-only"> – {t("common.languageSwitch")}</span>
            </Link>
            {local && (
              <Link variant="header" href={pathInLocale("/kirjaudu", locale)}>
                {session ? t("signIn.account") : t("signIn.link")}
              </Link>
            )}
          </>
        }
        footer={
          <>
            <p>{t("footer.organisation")}</p>
            <Link variant="footer" href={clubs}>
              {t("nav.clubs")}
            </Link>
          </>
        }
        footerNote={<p>{t("footer.timeNote")}</p>}
      >
        <SessionContext.Provider value={{ session, signedIn }}>{children}</SessionContext.Provider>
      </PageShell>
    </RouterProvider>
  );
}
