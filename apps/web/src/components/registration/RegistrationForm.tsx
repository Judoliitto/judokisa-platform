// The registration form (ux-brief.md F4; features/registration.md §5): who is registered, then
// each one's category, weight class, extra fields and contact details. The review, sending and
// the confirmation are the step after these two (#346): the drafts here are what they send.
import { useCallback, useEffect, useRef, useState } from "react";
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
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { dateAndTime, inLocale, type CompetitionOverview } from "../../lib/competition";
import {
  draftProblems,
  initialDraft,
  openCategories,
  type Draft,
  type RegistrationOptions,
  type RegistrationPerson,
} from "../../lib/registration";
import { useTaskActionBar } from "../../lib/task-bar";
import { PersonForm } from "./PersonForm";

type State = RegistrationOptions | "loading" | "denied" | "failed";

const STEP_PARAM = "vaihe";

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
      today={today}
      reload={reload}
    />
  );
}

/** The two steps of the form. */
function FormSteps({
  competition,
  options,
  registrant,
  today,
  reload,
}: {
  competition: CompetitionOverview;
  options: RegistrationOptions;
  registrant: string;
  today: string;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("registration");
  const locale = useLocale();
  useTaskActionBar();
  const [chosen, setChosen] = useState<string[]>([]);
  const [missingChoice, setMissingChoice] = useState(false);
  // What the user has changed; the rest comes from the options (initialDraft).
  const [edits, setEdits] = useState<Record<string, Partial<Draft>>>({});
  const [search, setSearch] = useSearchParams();

  const persons = options.items.filter((person) => chosen.includes(person.personId));
  // The step is in the address, so that the browser's Back returns to the persons. Nothing
  // else is: names and contact details never go into an address.
  const step = persons.length > 0 && search.get(STEP_PARAM) === "2" ? 1 : 0;

  // A new step is read from its start.
  const top = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    // The navigation has scrolled to the top; focusing must not scroll under the sticky tabs.
    top.current?.focus({ preventScroll: true });
  }, [step]);

  const drafts = persons.map((person) => ({
    person,
    draft: { ...initialDraft(person, options.categories), ...edits[person.personId] },
  }));
  const unfinished = drafts
    .filter(
      ({ person, draft }) =>
        draftProblems(person, draft, options.categories, options.extraFields).length > 0,
    )
    .map(({ person }) => fullName(person));
  const fee = competition.entryFee && inLocale(competition.entryFee, locale);

  function next() {
    if (persons.length === 0) {
      setMissingChoice(true);
      return;
    }
    setSearch({ [STEP_PARAM]: "2" }, { preventScrollReset: false });
  }

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-12">
      <div ref={top} tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-4">
        <Steps
          label={t("stepsLabel")}
          steps={[t("stepWho"), t("stepCategories"), t("stepConfirm")]}
          current={step}
          doneLabel={t("done")}
        />
        <ActingFor label={t("registrant")} name={registrant} />
        {options.registrationState === "full" && (
          <Notice tone="warning" size="compact" title={t("competitionFull")}>
            {t("competitionFullText")}
          </Notice>
        )}
        {step === 0 ? (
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
                // Nothing left to enter (BR-REG-010).
                isDisabled: person.categories.length > 0 && openCategories(person).length === 0,
              }))}
              value={chosen}
              onChange={(ids) => {
                setChosen(ids);
                setMissingChoice(false);
              }}
              errorMessage={missingChoice ? t("chooseOne") : undefined}
            />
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
            {drafts.map(({ person, draft }) => (
              <PersonForm
                key={person.personId}
                person={person}
                draft={draft}
                options={options}
                today={today}
                onChange={(change) => {
                  setEdits((before) => ({
                    ...before,
                    [person.personId]: { ...before[person.personId], ...change },
                  }));
                }}
                reload={reload}
              />
            ))}
            {/* #346 adds its "review" button here, after Back, and the third step. */}
            <ActionBar
              summary={
                <span role="status">
                  {unfinished.length === 0
                    ? t("ready")
                    : t("missing", { names: unfinished.join(", ") })}
                </span>
              }
            >
              <Button
                variant="secondary"
                onPress={() => {
                  setSearch({});
                }}
              >
                {t("back")}
              </Button>
            </ActionBar>
          </>
        )}
      </div>
      {(fee || competition.changesAllowedUntil) && (
        <aside className="hidden w-side shrink-0 flex-col gap-3 rounded-sm border-2 border-navy-600 p-5 text-meta text-muted lg:flex">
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

function fullName(person: RegistrationPerson): string {
  return `${person.firstName} ${person.lastName}`;
}
