// The registration form (ux-brief.md F4; features/registration.md §5): who is registered, then
// each one's category, weight class, extra fields and contact details, then the review and the
// confirmation. What the user has chosen is held here, over all the steps. A user who can
// register only themselves has no step for choosing persons.
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ActingFor,
  ActionBar,
  Button,
  Link,
  Notice,
  PersonPicker,
  Skeleton,
  Steps,
} from "@judokisa/ui";
import { useSearchParams } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { addChildPath } from "../../lib/add-child";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { useFamilyState } from "../../lib/family-state";
import { dateAndTime, inLocale, type CompetitionOverview } from "../../lib/competition";
import { myRegistrationsPath } from "../../lib/my-registrations";
import {
  currentDraft,
  draftProblems,
  nothingLeft,
  onlySelf,
  type Draft,
  type RegistrationOptions,
  type RegistrationPerson,
} from "../../lib/registration";
import type { SentEntry } from "../../lib/entry-submission";
import { useTaskActionBar } from "../../lib/task-bar";
import { SessionContext } from "../../lib/session";
import { AddChildLink } from "../family/AddChildLink";
import { AddedNotice } from "../family/AddedNotice";
import { Confirmation } from "./Confirmation";
import { PersonForm } from "./PersonForm";
import { ReviewStep, type SentRequest } from "./ReviewStep";

type State = RegistrationOptions | "loading" | "denied" | "failed";

const STEP_PARAM = "vaihe";
/** The address of each step: who, details, review, confirmation. */
const STEPS = [null, "2", "3", "valmis"];

export function RegistrationForm({
  competition,
  registrant,
  overviewPath,
  today,
}: {
  competition: CompetitionOverview;
  /** The signed-in user's name, shown on every step. */
  registrant: string;
  overviewPath: string;
  today: string;
}) {
  const t = useTranslations("registration");
  const call = useAuthorized();
  const competitionId = competition.id;
  const [state, setState] = useState<State>("loading");

  /** Every page of the caller's persons. A refused cursor starts again from the first page. */
  const read = useCallback(async (): Promise<State> => {
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        let options: RegistrationOptions | null = null;
        let cursor: string | null = null;
        for (;;) {
          const query: { cursor?: string } = cursor === null ? {} : { cursor };
          const answer = await call((headers) =>
            browserApi.GET("/competitions/{competitionId}/registration-options", {
              headers,
              params: { path: { competitionId }, query },
            }),
          );
          if (answer.response.status === 404) return "denied";
          if (answer.response.status === 400 && cursor !== null) break;
          const page: RegistrationOptions | undefined = answer.data;
          if (!page) return "failed";
          options = options ? { ...page, items: [...options.items, ...page.items] } : page;
          cursor = page.nextCursor;
          if (cursor === null) return options;
        }
      }
      return "failed";
    } catch {
      return "failed";
    }
  }, [call, competitionId]);

  useEffect(() => {
    let active = true;
    void read().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [read]);

  const reload = useCallback(async () => {
    const next = await read();
    // A failed second read keeps what is on the screen, with the choices made in it.
    setState((before) => (next === "failed" && typeof before === "object" ? before : next));
  }, [read]);

  if (state === "loading") return <Skeleton label={t("loading")} />;
  if (state === "denied") return <Notice tone="error" title={t("denied")} />;
  if (state === "failed") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{t("loadFailed")}</p>
        <Button
          variant="secondary"
          onPress={() => {
            setState("loading");
            void reload();
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }
  // The page's state comes from the cached public competition; this answer is current.
  if (state.registrationState === "closed" || state.registrationState === "not_open_yet") {
    const closed = state.registrationState === "closed";
    return (
      <Notice tone="info" title={t(closed ? "closed" : "notOpen")}>
        <p>
          <Link href={overviewPath}>{competition.name}</Link>
        </p>
      </Notice>
    );
  }
  return (
    <FormSteps
      competition={competition}
      options={state}
      registrant={registrant}
      overviewPath={overviewPath}
      today={today}
      reload={reload}
    />
  );
}

/** The steps of the form. */
function FormSteps({
  competition,
  options,
  registrant,
  overviewPath,
  today,
  reload,
}: {
  competition: CompetitionOverview;
  options: RegistrationOptions;
  registrant: string;
  overviewPath: string;
  today: string;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("registration");
  const mine = useTranslations("myRegistrations");
  const locale = useLocale();
  useTaskActionBar();
  const accountId = useContext(SessionContext)?.session?.account.accountId;
  const canAddChild = useCanAddChild();
  // Back from "Add child": who was chosen, a new child among them.
  const carried = useFamilyState();
  const [chosen, setChosen] = useState<string[]>(() => [...(carried?.chosen ?? [])]);
  const [missingChoice, setMissingChoice] = useState(false);
  // Counts the presses that couldn't go on: each takes the focus to what is wrong.
  const [refusals, setRefusals] = useState(0);
  // What the user has changed; the rest comes from the options (initialDraft).
  const [edits, setEdits] = useState<Record<string, Partial<Draft>>>({});
  const [search, setSearch] = useSearchParams();

  // The answers to what was sent last, while the confirmation shows them, and what was saved
  // before that in the same round: those that failed can be corrected and sent again.
  const [answered, setAnswered] = useState<{
    entries: SentEntry[];
    isShown: boolean;
    isRetried: boolean;
  } | null>(null);
  const [saved, setSaved] = useState<SentEntry[]>([]);
  const [showMissing, setShowMissing] = useState(false);
  const sent = useRef<SentRequest | null>(null);

  // With only themselves to register there is nothing to choose: they are the person, and the
  // details are the first step. `chosen` then holds them once they have changed or reviewed
  // something, so that a reload or a sent registration doesn't lead straight to the review.
  const only = onlySelf(options.items);
  // Someone whose last open category was taken meanwhile is no longer chosen: their row is
  // disabled, so they could not be unticked.
  const selected = options.items.filter(
    (person) => chosen.includes(person.personId) && !nothingLeft(person),
  );
  const persons = only ? [only] : selected;
  const first = only ? 1 : 0;

  const drafts = persons.map((person) => ({
    person,
    draft: currentDraft(person, options.categories, edits[person.personId]),
  }));
  const unfinished = drafts
    .filter(
      ({ person, draft }) =>
        draftProblems(person, draft, options.categories, options.extraFields).length > 0,
    )
    .map(({ person }) => fullName(person));

  // The step is in the address, so that the browser's Back returns to the one before. Nothing
  // else is: names and contact details never go into an address. A step that can't be shown, as
  // after a reload, gives way to the first one that can.
  const asked = search.get(STEP_PARAM);
  const isConfirmed = answered !== null && (!answered.isShown || asked === STEPS[3]);
  const canReview = persons.length > 0 && chosen.length > 0 && unfinished.length === 0;
  const step = isConfirmed
    ? 3
    : asked === STEPS[2] && canReview
      ? 2
      : only || (persons.length > 0 && (asked === STEPS[1] || asked === STEPS[2]))
        ? 1
        : 0;
  // The first step is at the tab's own address.
  const address = step === first ? null : (STEPS[step] ?? null);
  useEffect(() => {
    if (asked === address) return;
    setSearch(address === null ? {} : { [STEP_PARAM]: address }, { replace: true });
  }, [asked, address, setSearch]);

  if (answered && !answered.isShown && asked === STEPS[3]) {
    setAnswered({ ...answered, isShown: true });
  }
  if (answered?.isShown && asked !== STEPS[3]) {
    setSaved(answered.isRetried ? [...saved, ...answered.entries.filter(isSaved)] : []);
    setAnswered(null);
  }

  // A new step is read from its start.
  const top = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    // The persons' entries have changed since the options were read.
    if (shownStep.current === 3) void reload();
    shownStep.current = step;
    // The navigation has scrolled to the top; focusing must not scroll under the sticky tabs.
    top.current?.focus({ preventScroll: true });
  }, [step, reload]);

  // After the render that shows what is wrong.
  useEffect(() => {
    if (refusals === 0) return;
    top.current?.querySelector<HTMLElement>("[aria-invalid=true]:not(:disabled)")?.focus();
  }, [refusals]);

  const fee = competition.entryFee && inLocale(competition.entryFee, locale);

  function goTo(next: 0 | 1 | 2) {
    const value = next === first ? null : STEPS[next];
    setSearch(value ? { [STEP_PARAM]: value } : {}, { preventScrollReset: false });
  }

  function confirm(entries: SentEntry[]) {
    setAnswered({ entries, isShown: false, isRetried: false });
    const failed = entries.filter((entry) => !isSaved(entry)).map(({ person }) => person.personId);
    setChosen(failed);
    setEdits((before) => {
      const kept = Object.fromEntries(
        Object.entries(before).filter(([personId]) => failed.includes(personId)),
      );
      // Back from the confirmation shows the only person's details again: with no category
      // proposed, so that a second entry is made only on purpose.
      return only && failed.length === 0
        ? { [only.personId]: { categoryId: "", weightClass: "" } }
        : kept;
    });
  }

  function chooseOnly() {
    if (only) setChosen([only.personId]);
  }

  function next() {
    if (persons.length === 0) {
      setMissingChoice(true);
      setRefusals((before) => before + 1);
      return;
    }
    goTo(1);
  }

  function review() {
    if (unfinished.length > 0) {
      setShowMissing(true);
      setRefusals((before) => before + 1);
      return;
    }
    setShowMissing(false);
    chooseOnly();
    goTo(2);
  }

  const addChild = canAddChild && accountId !== undefined && (
    <AddChildLink
      variant="button"
      href={addChildPath(locale, competition.slug)}
      chosen={chosen}
      accountId={accountId}
    />
  );

  const stepNames = [t("stepWho"), t("stepCategories"), t("stepConfirm")];
  const isNothingLeft = only !== null && step === 1 && nothingLeft(only);

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-12">
      <div ref={top} tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-4">
        <Steps
          label={t("stepsLabel")}
          steps={stepNames.slice(first)}
          current={step - first}
          doneLabel={t("done")}
        />
        <ActingFor label={t("registrant")} name={registrant} />
        {carried?.added && step !== 3 && <AddedNotice added={carried.added} isRegistering />}
        {options.registrationState === "full" && step !== 3 && !isNothingLeft && (
          <Notice tone="warning" size="compact" title={t("competitionFull")}>
            {t("competitionFullText")}
          </Notice>
        )}
        {answered && step === 3 ? (
          <Confirmation
            entries={[...saved, ...answered.entries]}
            options={options}
            changesAllowedUntil={competition.changesAllowedUntil}
            overviewPath={overviewPath}
            onRetry={() => {
              setAnswered({ ...answered, isRetried: true });
              goTo(1);
            }}
          />
        ) : step === 2 ? (
          <ReviewStep
            competitionId={competition.id}
            drafts={drafts}
            options={options}
            fee={fee}
            sent={sent}
            onBack={() => {
              // What the review refused may have changed since the options were read.
              void reload();
              goTo(1);
            }}
            onSent={confirm}
          />
        ) : isNothingLeft ? (
          <>
            <Notice tone="info" size="compact" title={t("nothingLeft")} />
            <ActionBar>
              <Link variant="button" href={overviewPath}>
                {t("toCompetition")}
              </Link>
              <Link variant="primary" href={myRegistrationsPath(locale)}>
                <span className="unskew-control">{mine("title")}</span>
              </Link>
            </ActionBar>
          </>
        ) : step === 0 ? (
          <>
            <PersonPicker
              label={t("who")}
              description={t("whoHint")}
              persons={options.items.map((person) => ({
                id: person.personId,
                name: fullName(person),
                details: [
                  t(`relationship.${person.relationship}`),
                  person.birthYear === null
                    ? t("birthUnknown")
                    : t("born", { year: String(person.birthYear) }),
                  person.clubs.map((club) => club.name).join(", "),
                ]
                  .filter(Boolean)
                  .join(" · "),
                mark: person.existingEntries.length > 0 ? t("alreadyRegistered") : undefined,
                isDisabled: nothingLeft(person),
              }))}
              value={selected.map((person) => person.personId)}
              onChange={(ids) => {
                setChosen(ids);
                setMissingChoice(false);
              }}
              errorMessage={missingChoice ? t("chooseOne") : undefined}
            />
            {addChild}
            <ActionBar>
              <Button onPress={next}>{t("next")}</Button>
            </ActionBar>
          </>
        ) : (
          <>
            <h3 className="font-display text-section font-bold text-navy-600 italic">
              {t("detailsHeading")}
            </h3>
            <p className="text-meta text-muted">{t("retention")}</p>
            {/* With only the user there is no step for choosing persons to put it on. */}
            {only && addChild}
            {drafts.map(({ person, draft }) => (
              <PersonForm
                key={person.personId}
                person={person}
                draft={draft}
                options={options}
                today={today}
                showMissing={showMissing}
                onChange={(change) => {
                  chooseOnly();
                  setEdits((before) => ({
                    ...before,
                    [person.personId]: { ...before[person.personId], ...change },
                  }));
                }}
                reload={reload}
              />
            ))}
            <ActionBar
              summary={
                <span role="status">
                  {unfinished.length === 0
                    ? t("ready")
                    : t("missing", { names: unfinished.join(", ") })}
                </span>
              }
            >
              {!only && (
                <Button
                  variant="secondary"
                  onPress={() => {
                    goTo(0);
                  }}
                >
                  {t("back")}
                </Button>
              )}
              <Button onPress={review}>{t("review")}</Button>
            </ActionBar>
          </>
        )}
      </div>
      {(fee || competition.changesAllowedUntil) && (
        <aside className="hidden w-side shrink-0 flex-col gap-3 rounded-sm border-2 border-navy-600 p-5 text-meta text-muted shadow-card lg:flex">
          {fee && (
            <p>
              <span className="block font-bold text-ink">{t("fee")}</span>
              <span lang={fee.finnishOnly ? "fi" : undefined}>{fee.text}</span>
            </p>
          )}
          {competition.changesAllowedUntil && (
            <p>{t("changesUntil", dateAndTime(competition.changesAllowedUntil, locale))}</p>
          )}
        </aside>
      )}
    </div>
  );
}

/** Whether to offer "Add child": the API's answer. A failure just leaves the link out. */
function useCanAddChild(): boolean {
  const call = useAuthorized();
  const [canAdd, setCanAdd] = useState(false);
  useEffect(() => {
    let active = true;
    call((headers) => browserApi.GET("/me/people", { headers })).then(
      ({ data }) => {
        if (active) setCanAdd(data?.canAddChild ?? false);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [call]);
  return canAdd;
}

function isSaved({ result }: SentEntry): boolean {
  return result.outcome === "succeeded";
}

function fullName(person: RegistrationPerson): string {
  return `${person.firstName} ${person.lastName}`;
}
