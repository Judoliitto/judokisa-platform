import { SessionContext, useSession } from "../lib/session";
import { type ReactNode, useEffect, useState } from "react";
import {
  PrefetchPageLinks,
  useHref,
  useLocation,
  useMatches,
  useNavigate,
  useNavigation,
  useParams,
} from "react-router";
import {
  Link,
  NavigationProgress,
  PageShell,
  RouterProvider,
  type NavigationSession,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { isLocale, languageSwitchHref, pathInLocale, type Locale } from "../i18n/locale";
import { AdminTasksContext, useAdminTasks } from "../lib/admin-tasks";
import { browserApi } from "../lib/api";
import { MyTasksContext, useMyTasks } from "../lib/my-tasks";
import {
  accountPath,
  homePath,
  mayAdminister,
  navigationLinks,
  omatPath,
  pageHandle,
  type BackTarget,
  staffTask,
} from "../lib/navigation";
import { useCameFrom } from "./use-came-from";
import { useLinkIntent } from "./use-link-intent";
import { useFonts } from "./use-fonts";
import { usePageScripts } from "./use-page-scripts";
import { AdminTabs } from "./admin/AdminTabs";
import { TaskBarContext } from "../lib/task-bar";

/**
 * The site's page frame around every page, error pages included. Links in
 * packages/ui navigate on the client through React Router (RouterProvider).
 */
export function AppShell({
  children,
  canSignIn,
  testSite,
}: {
  children: ReactNode;
  canSignIn: boolean;
  testSite: boolean;
}) {
  const account = useSession(canSignIn);
  const t = useTranslations();
  const current = useLocale();
  const locale: Locale = isLocale(current) ? current : "fi";
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname, search } = location;
  // The next page is loading: `location` is its address until it is shown.
  const opening = useNavigation().location?.pathname;
  const isPending = opening !== undefined;
  const intended = useLinkIntent(location.key);
  usePageScripts(opening);
  useFonts();
  const matches = useMatches();
  const page = pageHandle(matches);
  const params = useParams();
  const person = account.session?.account.person;
  const context = { locale, params, matches, signedIn: person !== undefined };
  const nameOf = (name: BackTarget["name"]) => (typeof name === "string" ? t(name) : name.text);
  const listName = page.listName?.({ ...context, openWeight: t("resultsClass.openWeight") });
  const from = useCameFrom(
    listName === undefined ? null : { href: pathname + search, name: nameOf(listName) },
    page.returnsToList === true,
  );
  const fallback = page.back?.(context);
  const above = from
    ? { href: from.href, name: { text: from.name }, state: { viewKey: from.viewKey } }
    : fallback && { ...fallback, state: undefined };
  const aboveName = above && nameOf(above.name);
  const [taskBar, setTaskBar] = useState(false);
  // Omat reads the tasks again on arrival, so that it shows what was just changed.
  const tasks = useMyTasks(account.session, pathname === omatPath(locale));
  const adminTasks = useAdminTasks(account.session, location);
  const count = adminTasks.items.reduce((total, item) => total + item.count, 0);
  const waitingLabel = (count: number) => t("nav.waitingDecisions", { count });
  const other: Locale = locale === "fi" ? "en" : "fi";
  const dateOfBirth = locale === "fi" ? "/syntymaaika" : "/en/syntymaaika";
  const askBirth = account.session?.account.accountState === "needs_date_of_birth";

  // A missing date of birth is asked before anything else (BR-ID-023, AC-ID-011).
  useEffect(() => {
    if (askBirth && pathname !== dateOfBirth) void navigate(dateOfBirth, { replace: true });
  }, [askBirth, pathname, dateOfBirth, navigate]);

  async function signOut() {
    try {
      const { response } = await browserApi.POST("/auth/sign-out");
      if (!response.ok && response.status !== 401) throw new Error("Sign-out failed");
      account.signedIn(null);
    } catch {
      // The account page has its own sign-out button, which says when it fails.
      void navigate(accountPath(locale));
    }
  }

  // The server, and the browser until the session is restored, show the signed-out navigation:
  // the same page for every visitor. Signing in exists only where mock sign-in is on.
  const session: NavigationSession | undefined = !canSignIn
    ? undefined
    : person
      ? {
          state: "signedIn",
          name: `${person.firstName} ${person.lastName}`,
          mayAdminister: mayAdminister(account.session?.account.roles ?? []),
          tasks:
            tasks.state === "ready"
              ? tasks.items.map((item) =>
                  staffTask({ ...item.summary, roles: item.roles }, locale, {
                    role: (role) => t(`manage.shell.roles.${role}`),
                    status: (status) => t(`manage.shell.status.${status}`),
                  }),
                )
              : [],
          onSignOut: () => void signOut(),
        }
      : {
          state: "signedOut",
          signInHref: accountPath(locale),
          createAccountHref: accountPath(locale),
        };

  // Beside the frame: the sign that a tapped page is on its way, and the early fetch of the page
  // of a link that the reader has reached for.
  const navigation = (
    <>
      <NavigationProgress isPending={isPending} label={t("common.loadingPage")} />
      {intended !== null && <PrefetchPageLinks key={intended} page={intended} />}
    </>
  );

  if (page.ownFrame) {
    return (
      <RouterProvider navigate={(path, options) => void navigate(path, options)} useHref={useHref}>
        {navigation}
        {children}
      </RouterProvider>
    );
  }

  return (
    <RouterProvider navigate={(path, options) => void navigate(path, options)} useHref={useHref}>
      {navigation}
      <PageShell
        skipLinkLabel={t("common.skipToContent")}
        home={{ href: homePath(locale), label: t("common.homeLink") }}
        navLabel={t("common.mainNav")}
        siteNotice={testSite ? { title: t("testSite.title"), text: t("testSite.text") } : undefined}
        links={navigationLinks(
          locale,
          (key) =>
            key === "allTasks"
              ? t("omat.allTasks")
              : key === "registrations"
                ? t("myRegistrations.title")
                : t(`nav.${key}`),
          { manages: tasks.manages },
        )}
        section={page.section}
        currentHref={pathname}
        bottomNav={page.bottomNav !== false && !taskBar}
        {...(above && aboveName
          ? {
              back: {
                href: above.href,
                state: above.state,
                label: aboveName,
                arrowLabel: t("common.backTo", { name: aboveName }),
                arrowOnly: page.ownBackLink === true,
              },
            }
          : {})}
        {...(session ? { session } : {})}
        adminCount={
          adminTasks.enabled
            ? {
                count,
                label: waitingLabel(count),
                menuLabel: t("nav.adminWaitingDecisions", { count }),
              }
            : undefined
        }
        {...(page.section === "admin" &&
          session?.state === "signedIn" &&
          session.mayAdminister && {
            subNavigation: (
              <AdminTabs
                locale={locale}
                pathname={pathname}
                requestsCount={{ count, label: waitingLabel(count) }}
              />
            ),
          })}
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
        footer={
          <>
            <p>{t("footer.organisation")}</p>
            <p>
              <Link variant="footer" href={pathInLocale("/api-docs", locale)}>
                {t("footer.apiDocs")}
              </Link>
            </p>
          </>
        }
        footerNote={<p>{t("footer.timeNote")}</p>}
      >
        <SessionContext.Provider value={account}>
          <MyTasksContext.Provider value={tasks}>
            <AdminTasksContext.Provider value={adminTasks}>
              <TaskBarContext.Provider value={setTaskBar}>{children}</TaskBarContext.Provider>
            </AdminTasksContext.Provider>
          </MyTasksContext.Provider>
        </SessionContext.Provider>
      </PageShell>
    </RouterProvider>
  );
}
