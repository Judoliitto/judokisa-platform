import { Link, useLocation } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../i18n/locale";

// Empty page shell. Real pages come in slice 1 (#8); tokens and components in #7.
export default function Home() {
  const t = useTranslations();
  const locale = useLocale();
  const { pathname } = useLocation();
  const other = locale === "fi" ? "en" : "fi";

  return (
    <>
      <title>{t("home.title")}</title>
      <header>
        <nav aria-label={t("common.languageNav")}>
          <Link to={pathInLocale(pathname, other)} lang={other} hrefLang={other}>
            {t("common.languageSwitch")}
          </Link>
        </nav>
      </header>
      <main>
        <h1>{t("home.heading")}</h1>
        <p>{t("home.intro")}</p>
      </main>
    </>
  );
}
