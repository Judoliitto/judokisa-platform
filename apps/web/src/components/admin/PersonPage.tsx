// One person for an Administrator (features/admin.md BR-ADM-004 to BR-ADM-007, BR-ADM-014).
// The page reads the person once, and the history only after that: two reads at the same moment
// could both be recorded as openings. Later reads within an hour add none (the API decides).
import { useCallback, useEffect, useState } from "react";
import { Avatar, Button, Notice, Skeleton, StatusBadge } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { ageOn, type UserPage } from "../../lib/admin-person";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { formatFinnishDay } from "../../lib/dates";
import { finnishDate } from "../../lib/profile";
import { fullName } from "../../lib/who-can-act";
import { NotFoundPage } from "../ErrorPage";
import { AdminPage } from "./AdminOnly";
import { CompetitionRoles } from "./CompetitionRoles";
import { LOGIN_TONES } from "./login-tones";
import { PersonDetails } from "./PersonDetails";
import { PersonFamily } from "./PersonFamily";
import { PersonHistory } from "./PersonHistory";
import { PersonLogin } from "./PersonLogin";
import { PersonRoles } from "./PersonRoles";

type Read = UserPage | "missing" | "failed";

export function PersonPage({
  personId,
  today,
  viewerId,
}: {
  personId: string;
  today: string;
  viewerId: string;
}) {
  const t = useTranslations("admin.person");
  const call = useAuthorized();
  const [state, setState] = useState<Read | "savedNotRead" | null>(null);
  // Counts what was saved or read again: the history is read after each.
  const [revision, setRevision] = useState(0);

  const read = useCallback(async (): Promise<Read> => {
    try {
      const { data, response } = await call((headers) =>
        browserApi.GET("/users/{personId}", { headers, params: { path: { personId } } }),
      );
      // Not an Administrator any more, and nobody by this address, look the same.
      if ([400, 403, 404].includes(response.status)) return "missing";
      return data ?? "failed";
    } catch {
      return "failed";
    }
  }, [call, personId]);

  useEffect(() => {
    let active = true;
    // Two reads at the same moment could both be recorded, so it is sent only once the page is
    // there to stay: React's strict mode, in development, mounts each page twice.
    const timer = setTimeout(() => {
      void read().then((next) => {
        if (active) setState(next);
      });
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [read]);

  const reload = async () => {
    const next = await read();
    if (next === "failed") return false;
    setState(next);
    setRevision((count) => count + 1);
    return true;
  };

  const lost = useCallback(() => {
    setState("missing");
  }, []);

  if (state === "missing") return <NotFoundPage />;
  if (state === null || typeof state === "string") {
    return (
      <AdminPage>
        <title>{t("title")}</title>
        <meta name="robots" content="noindex" />
        {state === null ? (
          <Skeleton label={t("loading")} rows={6} />
        ) : (
          <Notice
            tone="error"
            size="compact"
            title={t(state === "savedNotRead" ? "savedNotRead" : "loadFailed")}
            isLive
            actions={
              <Button
                variant="secondary"
                onPress={() => {
                  setState(null);
                  void read().then(setState);
                }}
              >
                {t("retry")}
              </Button>
            }
          />
        )}
      </AdminPage>
    );
  }

  const { person, isMe, erasedAt, account } = state;
  const forAccount = {
    page: state,
    today,
    onLost: lost,
    onChanged: (next: UserPage) => {
      setState(next);
      setRevision((count) => count + 1);
    },
    onReload: reload,
  };
  return (
    <AdminPage>
      <title>{t("title")}</title>
      <meta name="robots" content="noindex" />
      <PersonHeading page={state} today={today} />
      {!isMe && (
        <Notice tone="info" size="compact" title={t("recorded.title")}>
          {t("recorded.text")}
        </Notice>
      )}
      {erasedAt !== null ? (
        <Notice
          tone="warning"
          size="compact"
          title={t("erased.title", { date: formatFinnishDay(erasedAt) })}
        >
          {t("erased.text")}
        </Notice>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-3 lg:gap-12">
          <div className="flex min-w-0 flex-col gap-8 lg:col-span-2">
            <PersonDetails
              page={state}
              today={today}
              onLost={lost}
              onSaved={async (saved, isDateChanged) => {
                // A date of birth also decides who can act for the person: only the API knows.
                const next = isDateChanged ? await read() : { ...state, person: saved };
                setState(next === "failed" ? "savedNotRead" : next);
                setRevision((count) => count + 1);
              }}
              onReload={reload}
            />
            <PersonLogin {...forAccount} />
            {account !== null && <PersonRoles {...forAccount} account={account} />}
          </div>
          <div className="flex min-w-0 flex-col gap-8">
            <CompetitionRoles page={state} />
            <PersonFamily page={state} today={today} viewerId={viewerId} onReload={reload} />
          </div>
        </div>
      )}
      <PersonHistory personId={person.id} revision={revision} onLost={lost} />
    </AdminPage>
  );
}

function PersonHeading({ page, today }: { page: UserPage; today: string }) {
  const t = useTranslations("admin.person");
  const status = useTranslations("admin.loginStatus");
  const { person, isMe, erasedAt } = page;
  const name = fullName(person);
  const login = page.account?.status ?? "none";
  const clubs = person.clubs.map((club) => club.name).join(", ");

  return (
    <div className="flex items-center gap-4">
      <Avatar
        name={name}
        tone="solid"
        size="xl"
        avatar={person.avatar}
        avatarBelt={person.avatarBelt}
      />
      <div className="flex min-w-0 flex-col items-start gap-1">
        <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
          {name}
        </h1>
        {erasedAt === null && (
          <>
            <p>
              {person.dateOfBirth === null
                ? t("noBirthDate")
                : t("born", {
                    date: finnishDate(person.dateOfBirth),
                    age: ageOn(person.dateOfBirth, today),
                  })}
              {" · "}
              {clubs || t("noClub")}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge tone={LOGIN_TONES[login]}>{status(login)}</StatusBadge>
              {isMe && (
                <StatusBadge tone="info" variant="chip">
                  {t("isMe")}
                </StatusBadge>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
