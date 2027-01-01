// The competition's Registration tab (ux-brief.md F4, features/registration.md §5). Its states
// follow the public competition; the form is for a signed-in user and runs in the browser. A
// child of the competition page layout, which shows the header, the tabs and the cancelled banner.
import { useContext } from "react";
import { Link, Notice, Skeleton } from "@judokisa/ui";
import { useRouteLoaderData } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { LinkPreview } from "../components/LinkPreview";
import { RegistrationForm } from "../components/registration/RegistrationForm";
import { PAGE_CACHE } from "../lib/cache";
import {
  competitionPath,
  dateAndTime,
  registrationView,
  type CompetitionTab,
  type RegistrationView,
} from "../lib/competition";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import { accountPath, competitionBack, type PageHandle } from "../lib/navigation";
import { SessionContext } from "../lib/session";
import type { loader as competitionLoader } from "./competition";
import type { Route } from "./+types/competition-registration";

export const handle: PageHandle & { tab: CompetitionTab } = {
  tab: "registration",
  back: competitionBack,
};

export function headers() {
  return { "Cache-Control": PAGE_CACHE.minute };
}

export function loader() {
  return {
    // Signing in exists only where mock sign-in is on, until the identity service is deployed.
    canSignIn: webConfig.mockSignIn,
    // The last date of birth the calendar offers comes from the injectable clock.
    today: finnishToday(webConfig.clock.now()),
  };
}

export default function CompetitionRegistration({ loaderData }: Route.ComponentProps) {
  const loaded = useRouteLoaderData<typeof competitionLoader>("routes/competition");
  if (!loaded) throw new Error("The competition layout did not load");
  const { competition } = loaded;
  const t = useTranslations("registration");
  const locale = useLocale();
  const view = registrationView(competition, new Date(loaded.now));
  const context = useContext(SessionContext);
  const session = context?.session;
  const takesEntries = view.kind === "open" || view.kind === "full";

  return (
    <div className="mx-auto flex max-w-page flex-col gap-5 px-4 py-6 hyphens-auto wrap-anywhere lg:px-10 lg:py-8">
      <LinkPreview
        title={t("title", { name: competition.name })}
        description={t("description", { name: competition.name })}
      />
      {/* The competition's name is the h1 of the page layout (routes/competition.tsx). */}
      <h2 className="sr-only">{t("heading")}</h2>
      {!takesEntries ? (
        <NotTaking view={view} />
      ) : context?.restoring ? (
        <Skeleton label={t("loading")} />
      ) : session ? (
        <RegistrationForm
          key={`${session.account.accountId}/${competition.id}`}
          competition={competition}
          registrant={`${session.account.person.firstName} ${session.account.person.lastName}`}
          overviewPath={competitionPath(competition.slug, locale)}
          today={loaderData.today}
        />
      ) : (
        <div className="flex max-w-side flex-col items-start gap-4">
          {view.kind === "full" && (
            <Notice tone="warning" size="compact" title={t("competitionFull")}>
              {t("competitionFullText")}
            </Notice>
          )}
          {loaderData.canSignIn ? (
            <>
              <p>{t("signedOut")}</p>
              <Link variant="primary" href={accountPath(locale)}>
                <span className="unskew-control">{t("signIn")}</span>
              </Link>
            </>
          ) : (
            <p>{t("unavailable")}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Registration can't be used: not open yet, closed, completed or cancelled. */
function NotTaking({ view }: { view: RegistrationView }) {
  const t = useTranslations("registration");
  const locale = useLocale();
  switch (view.kind) {
    // The layout shows the cancelled banner with the reason.
    case "cancelled":
      return <p>{t("cancelled")}</p>;
    case "completed":
      return <Notice tone="info" title={t("completed")} />;
    case "not_open_yet":
      return (
        <Notice tone="info" title={t("notOpen")}>
          {view.opensAt && <p>{t("opens", dateAndTime(view.opensAt, locale))}</p>}
        </Notice>
      );
    default:
      return (
        <Notice tone="info" title={t("closed")}>
          <p>{t("contactOrganizer")}</p>
        </Notice>
      );
  }
}
