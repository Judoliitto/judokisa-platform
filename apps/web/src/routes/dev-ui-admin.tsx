import { Button, PageShell, TabNav, type NavigationLink } from "@judokisa/ui";
import { useState } from "react";
import { data, useLocation } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { DevUiAdmin } from "../components/DevUiAdmin";
import { isLocale, languageSwitchHref, type Locale } from "../i18n/locale";
import { webConfig } from "../lib/config.server";
import { homePath, navigationLinks, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/dev-ui-admin";

// The catalogue's page of the administration (design-system.md §5.1, §5.3): PageShell as an
// Administrator sees it, with all five header tabs.
// Only locally and in preview stacks (BR-UI-010).
export function loader() {
  if (!webConfig.devUiCatalogue) throw data(null, { status: 404 });
  return { testSite: webConfig.testSite };
}

export const handle: PageHandle = { ownFrame: true };

// sample-data.md §6 and §8: the usual name, and one that doesn't fit the account button.
const NAMES = { short: "Kaisa Nieminen", long: "Maximilian-Alexander Kuusikoski-Hämäläinen" };

export default function DevUiAdminPage({ loaderData }: Route.ComponentProps) {
  const t = useTranslations();
  const current = useLocale();
  const locale: Locale = isLocale(current) ? current : "fi";
  const other: Locale = locale === "fi" ? "en" : "fi";
  const { pathname, search } = useLocation();
  const parameters = new URLSearchParams(search);
  const name = parameters.get("nimi") === "pitka" ? NAMES.long : NAMES.short;
  const isRequestsTab = parameters.has("pyynnot");
  const [count, setCount] = useState(2);
  const [bottomNav, setBottomNav] = useState(true);
  const [siteNotice, setSiteNotice] = useState(loaderData.testSite);
  const countBadge = { count, label: t("nav.waitingDecisions", { count }) };
  const tabHref = (requests: boolean) => {
    const query = new URLSearchParams(search);
    if (requests) query.set("pyynnot", "");
    else query.delete("pyynnot");
    return query.size ? `${pathname}?${query.toString()}` : pathname;
  };

  const site = navigationLinks(
    locale,
    (key) =>
      key === "allTasks"
        ? t("omat.allTasks")
        : key === "registrations"
          ? t("myRegistrations.title")
          : t(`nav.${key}`),
    { manages: false },
  );
  // Materiaalit, which the site doesn't have yet, makes the five tabs of the widest header. The
  // administration's link leads here, so that its tab is the current one.
  const clubs = site.findIndex((link) => link.href.endsWith("/seurat")) + 1;
  const links: NavigationLink[] = [
    ...site.slice(0, clubs),
    {
      label: t("devUi.admin.materials"),
      href: `${pathname}?materials`,
      section: "competitions",
      who: "everyone",
    },
    ...site
      .slice(clubs)
      .map((link) => (link.section === "admin" ? { ...link, href: pathname } : link)),
  ];

  return (
    <PageShell
      skipLinkLabel={t("common.skipToContent")}
      home={{ href: homePath(locale), label: t("common.homeLink") }}
      navLabel={t("common.mainNav")}
      links={links}
      section="admin"
      currentHref={pathname}
      adminCount={{ ...countBadge, menuLabel: t("nav.adminWaitingDecisions", { count }) }}
      bottomNav={bottomNav}
      siteNotice={siteNotice ? { title: t("testSite.title"), text: t("testSite.text") } : undefined}
      session={{ state: "signedIn", name, mayAdminister: true, onSignOut: () => undefined }}
      language={{
        current: { lang: locale, label: t("common.languageName") },
        other: {
          lang: other,
          label: t("common.otherLanguageName"),
          short: t("common.languageSwitchShort"),
          switchLabel: t("common.languageSwitch"),
          href: languageSwitchHref({ pathname, search }, other),
        },
      }}
      labels={{
        menu: t("nav.menu"),
        closeMenu: t("nav.closeMenu"),
        tasks: t("nav.tasks"),
        language: t("common.languageNav"),
        signIn: t("signIn.link"),
        createAccount: t("nav.createAccount"),
        signOut: t("signIn.signOut"),
      }}
      footer={<p>{t("footer.organisation")}</p>}
    >
      <title>{t("devUi.admin.heading")}</title>
      <meta name="robots" content="noindex" />
      <TabNav
        label={t("devUi.admin.tabNav")}
        overflow="scroll"
        items={[
          { href: tabHref(false), label: t("admin.users.title"), current: !isRequestsTab },
          {
            href: tabHref(true),
            label: t("devUi.admin.requests"),
            current: isRequestsTab,
            count: countBadge,
          },
        ]}
      />
      <div className="mx-auto flex max-w-page flex-col gap-8 px-4 py-6 lg:px-10 lg:py-8">
        <h1 className="text-title font-extrabold wrap-anywhere text-navy-600 uppercase italic hyphens-auto">
          {t("devUi.admin.heading")}
        </h1>
        <div className="flex flex-wrap gap-3">
          {[0, 2, 112].map((exampleCount) => (
            <Button
              key={exampleCount}
              variant="secondary"
              aria-pressed={count === exampleCount}
              onPress={() => {
                setCount(exampleCount);
              }}
            >
              {t("devUi.admin.showCount", { count: exampleCount })}
            </Button>
          ))}
          <Button
            variant="secondary"
            aria-pressed={bottomNav}
            onPress={() => {
              setBottomNav((visible) => !visible);
            }}
          >
            {t("devUi.admin.bottomNav")}
          </Button>
          <Button
            variant="secondary"
            aria-pressed={siteNotice}
            onPress={() => {
              setSiteNotice((visible) => !visible);
            }}
          >
            {t("devUi.admin.siteNotice")}
          </Button>
        </div>
        <DevUiAdmin />
      </div>
    </PageShell>
  );
}
