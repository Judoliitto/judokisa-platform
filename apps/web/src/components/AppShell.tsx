import { SessionContext, useSession } from "../lib/session";
import { type ReactNode, useEffect } from "react";
import { useHref, useLocation, useNavigate } from "react-router";
import { Link, PageShell, RouterProvider } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { languageSwitchHref, pathInLocale } from "../i18n/locale";

/**
 * The site's page frame around every page, error pages included. Links in
 * packages/ui navigate on the client through React Router (RouterProvider).
 */
export function AppShell({ children, local }: { children: ReactNode; local: boolean }) {
  const account = useSession(local);
  const t = useTranslations();
  const locale = useLocale();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const other = locale === "fi" ? "en" : "fi";
  const home = pathInLocale("/", locale);
  const clubs = pathInLocale("/seurat", locale);
  const dateOfBirth = pathInLocale("/syntymaaika", locale);
  const askBirth = account.session?.account.accountState === "needs_date_of_birth";

  // A missing date of birth is asked before anything else (BR-ID-023, AC-ID-011).
  useEffect(() => {
    if (askBirth && pathname !== dateOfBirth) void navigate(dateOfBirth, { replace: true });
  }, [askBirth, pathname, dateOfBirth, navigate]);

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
                {account.session ? t("signIn.account") : t("signIn.link")}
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
        <SessionContext.Provider value={account}>{children}</SessionContext.Provider>
      </PageShell>
    </RouterProvider>
  );
}
