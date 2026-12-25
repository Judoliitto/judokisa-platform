// Changing an entry (F4; features/registration.md §5, BR-REG-017): category, weight class, extra
// fields and contact details, in the registration form's own fields. After the changes deadline
// only the contact details.
import { useCallback, useContext, useEffect, useState } from "react";
import { ActionBar, Button, Checkbox, Link, Notice, Skeleton } from "@judokisa/ui";
import { data, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { ConflictNotice } from "../components/ConflictNotice";
import { PersonForm } from "../components/registration/PersonForm";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import { failureReason, type FailureReason } from "../lib/entry-submission";
import {
  draftOf,
  entryPatch,
  mayChange,
  movesToIneligible,
  myRegistrationsPath,
  noChangeReason,
  participantNames,
  personForEntry,
  type Entry,
} from "../lib/my-registrations";
import { accountPath, type PageHandle } from "../lib/navigation";
import {
  draftProblems,
  type Draft,
  type RegistrationOptions,
  type RegistrationPerson,
} from "../lib/registration";
import { SessionContext } from "../lib/session";
import { useTaskActionBar } from "../lib/task-bar";
import type { Route } from "./+types/change-registration";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale }) => ({ href: myRegistrationsPath(locale), name: "myRegistrations.title" }),
};

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return { today: finnishToday(webConfig.clock.now()) };
}

interface Loaded {
  entry: Entry;
  options: RegistrationOptions;
  person: RegistrationPerson;
}

export default function ChangeRegistration({ params, loaderData }: Route.ComponentProps) {
  const t = useTranslations("myRegistrations");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const signedIn = context?.session?.account.accountId;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-5 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{t("changeTitle")}</title>
      <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
        {t("changeTitle")}
      </h1>
      {context?.restoring ? (
        <Skeleton label={t("loading")} />
      ) : !signedIn ? (
        <p>
          {t("signInFirst")} <Link href={accountPath(locale)}>{t("toSignIn")}</Link>
        </p>
      ) : (
        <LoadedEntry
          key={`${signedIn}/${params.entryId}`}
          entryId={params.entryId}
          today={loaderData.today}
        />
      )}
    </div>
  );
}

function LoadedEntry({ entryId, today }: { entryId: string; today: string }) {
  const t = useTranslations("myRegistrations");
  const locale = useLocale();
  const call = useAuthorized();
  const [state, setState] = useState<Loaded | "failed" | "missing" | null>(null);

  const read = useCallback(async (): Promise<Loaded | "failed" | "missing"> => {
    try {
      const { data: entry, response } = await call((headers) =>
        browserApi.GET("/entries/{entryId}", { headers, params: { path: { entryId } } }),
      );
      // An address that isn't an ID, someone else's entry and a deleted one look the same.
      if (response.status === 404 || response.status === 400) return "missing";
      const personId = entry?.participants[0]?.personId;
      if (!entry || !personId) return "failed";
      const { data: options } = await call((headers) =>
        browserApi.GET("/competitions/{competitionId}/registration-options", {
          headers,
          params: { path: { competitionId: entry.competitionId }, query: { personId } },
        }),
      );
      const person = options?.items.find((each) => each.personId === personId);
      return options && person
        ? { entry, options, person: personForEntry(person, entry) }
        : "failed";
    } catch {
      return "failed";
    }
  }, [call, entryId]);

  useEffect(() => {
    let active = true;
    void read().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [read]);

  function reload() {
    setState(null);
    void read().then(setState);
  }

  if (state === null) return <Skeleton label={t("loading")} />;
  const toList = <Link href={myRegistrationsPath(locale)}>{t("title")}</Link>;
  if (state === "missing") {
    return (
      <Notice tone="error" size="compact" title={t("notFound")}>
        {toList}
      </Notice>
    );
  }
  if (state === "failed") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{t("loadFailed")}</p>
        <Button variant="secondary" onPress={reload}>
          {t("retry")}
        </Button>
      </div>
    );
  }
  if (!mayChange(state.entry)) {
    return (
      <Notice tone="info" size="compact" title={t(noChangeReason(state.entry))}>
        {toList}
      </Notice>
    );
  }
  return <EntryForm key={state.entry.version} {...state} today={today} reload={reload} />;
}

function EntryForm({
  entry,
  options,
  person,
  today,
  reload,
}: Loaded & { today: string; reload: () => void }) {
  const t = useTranslations("myRegistrations");
  const registration = useTranslations("registration");
  const locale = useLocale();
  const navigate = useNavigate();
  const call = useAuthorized();
  useTaskActionBar();
  const [draft, setDraft] = useState<Draft>(() => draftOf(entry));
  const [showMissing, setShowMissing] = useState(false);
  const [isAccepted, setAccepted] = useState(false);
  const [askAcceptance, setAskAcceptance] = useState(false);
  const [failure, setFailure] = useState<FailureReason | "stale" | null>(null);
  const [isPending, setPending] = useState(false);

  const seesContact = entry.contact !== undefined && entry.canChangeContact;
  const only = !entry.canChangeCategory ? "contact" : seesContact ? undefined : "choices";
  const name = participantNames(entry);
  const needsAcceptance = movesToIneligible(entry, person, draft);

  async function save() {
    if (isPending) return;
    const problems = draftProblems(person, draft, options.categories, options.extraFields).filter(
      (problem) => only === undefined || (problem === "email") === (only === "contact"),
    );
    setFailure(null);
    if (problems.length > 0) {
      setShowMissing(true);
      return;
    }
    if (needsAcceptance && !isAccepted) {
      setAskAcceptance(true);
      return;
    }
    const patch = entryPatch(entry, person, draft, options.extraFields, needsAcceptance);
    if (!patch) {
      void navigate(myRegistrationsPath(locale));
      return;
    }
    setPending(true);
    try {
      const {
        data: saved,
        error,
        response,
      } = await call((headers) =>
        browserApi.PATCH("/entries/{entryId}", {
          headers,
          params: { path: { entryId: entry.id }, header: { "If-Match": entry.version } },
          body: patch,
        }),
      );
      if (saved) void navigate(myRegistrationsPath(locale), { state: { saved: true } });
      else setFailure(response.status === 412 ? "stale" : failureReason(error));
    } catch {
      setFailure("other");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 lg:w-3/5">
      <p className="font-bold">{entry.competition.name}</p>
      {only === "contact" && <Notice tone="info" size="compact" title={t("onlyContact")} />}
      <PersonForm
        person={person}
        draft={draft}
        options={options}
        today={today}
        showMissing={showMissing}
        only={only}
        onChange={(change) => {
          setDraft((before) => ({ ...before, ...change }));
          if (change.categoryId !== undefined) setAccepted(false);
        }}
        reload={() => Promise.resolve()}
      />
      {needsAcceptance && (
        <Checkbox
          label={registration("accept", { name })}
          name="accept"
          isSelected={isAccepted}
          onChange={setAccepted}
          {...(askAcceptance && !isAccepted
            ? { errorMessage: registration("acceptRequired") }
            : {})}
        />
      )}
      {failure === "stale" ? (
        <ConflictNotice onReload={reload} />
      ) : (
        failure && (
          <Notice tone="error" size="compact" isLive title={t("saveFailed")}>
            {registration(`failure.${failure}`)}
          </Notice>
        )
      )}
      <ActionBar>
        <Link variant="button" href={myRegistrationsPath(locale)}>
          {registration("back")}
        </Link>
        <Button onPress={() => void save()} isPending={isPending}>
          {t("save")}
        </Button>
      </ActionBar>
    </div>
  );
}
