// The form's last step before sending (features/registration.md §5 "Review"). A dry run of
// createEntries says what would happen now: warnings to accept, a place on the waiting list or
// an entry that can't be made. Then the same request is sent for real.
import { useEffect, useRef, useState } from "react";
import {
  ActionBar,
  Button,
  Card,
  CardRow,
  Checkbox,
  Notice,
  Skeleton,
  StatusBadge,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { inLocale } from "../../lib/competition";
import {
  failureReason,
  needsAcceptance,
  newEntry,
  type EntryItemResult,
  type NewEntry,
  type PersonDraft,
  type SentEntry,
} from "../../lib/entry-submission";
import { NO_CLUB, type RegistrationOptions } from "../../lib/registration";
import { useEntryTexts } from "./entry-texts";

/** The last request sent and its key. The same request again, after no answer, is not saved twice. */
export interface SentRequest {
  body: string;
  key: string;
}

type Failure = "closed" | "denied" | "sendFailed";

export function ReviewStep({
  competitionId,
  drafts,
  options,
  fee,
  sent,
  onBack,
  onSent,
}: {
  competitionId: string;
  drafts: readonly PersonDraft[];
  options: RegistrationOptions;
  fee: { text: string; finnishOnly: boolean } | null;
  /** Kept by the form, so that going back and returning doesn't lose the key. */
  sent: { current: SentRequest | null };
  onBack: () => void;
  onSent: (entries: SentEntry[]) => void;
}) {
  const t = useTranslations("registration");
  const locale = useLocale();
  const call = useAuthorized();
  const texts = useEntryTexts(options);
  const [preview, setPreview] = useState<readonly EntryItemResult[] | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set());
  const [askAcceptance, setAskAcceptance] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [isSending, setSending] = useState(false);
  // Set at once, unlike the state: a double click sends one request.
  const busy = useRef(false);

  // A string, so that the dry run is made again only when the entries themselves change.
  const entries = JSON.stringify(
    drafts.map((each) => newEntry(each, options.extraFields, accepted.has(each.person.personId))),
  );
  const checked = JSON.stringify(drafts.map((each) => newEntry(each, options.extraFields, false)));

  useEffect(() => {
    let active = true;
    void call((headers) =>
      browserApi.POST("/competitions/{competitionId}/entries", {
        headers,
        params: {
          path: { competitionId },
          query: { dryRun: true },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: { entries: JSON.parse(checked) as NewEntry[] },
      }),
    )
      .then(({ data, error, response }) => {
        if (!active) return;
        if (data) setPreview(data.results);
        else {
          setPreview("failed");
          setFailure(wholeFailure(response.status, error));
        }
      })
      .catch(() => {
        if (active) setPreview("failed");
      });
    return () => {
      active = false;
    };
  }, [attempt, call, checked, competitionId]);

  if (preview === null) return <Skeleton label={t("checking")} />;
  if (preview === "failed") {
    const final = failure === "closed" || failure === "denied";
    return (
      <>
        <Notice tone="error" size="compact" isLive title={t(final ? failure : "checkFailed")} />
        <ActionBar>
          <Button variant="secondary" onPress={onBack}>
            {t("back")}
          </Button>
          {!final && (
            <Button
              onPress={() => {
                setPreview(null);
                setFailure(null);
                setAttempt((before) => before + 1);
              }}
            >
              {t("retry")}
            </Button>
          )}
        </ActionBar>
      </>
    );
  }

  const rows = drafts.flatMap(({ person, draft }, index) => {
    const result = preview[index];
    return result ? [{ person, draft, result }] : [];
  });
  const refused = rows.filter(({ result }) => result.outcome === "failed");
  const unaccepted = rows.filter(
    ({ person, result }) => needsAcceptance(result) && !accepted.has(person.personId),
  );

  async function send() {
    if (busy.current) return;
    if (unaccepted.length > 0) {
      setAskAcceptance(true);
      return;
    }
    busy.current = true;
    setSending(true);
    setFailure(null);
    if (sent.current?.body !== entries) {
      sent.current = { body: entries, key: crypto.randomUUID() };
    }
    const { key } = sent.current;
    try {
      const { data, error, response } = await call((headers) =>
        browserApi.POST("/competitions/{competitionId}/entries", {
          headers,
          params: { path: { competitionId }, header: { "Idempotency-Key": key } },
          body: { entries: JSON.parse(entries) as NewEntry[] },
        }),
      );
      if (data) {
        // Answered: the failed ones are tried again as a new request, even if nothing changes.
        sent.current = null;
        onSent(
          drafts.flatMap((each, index) => {
            const result = data.results[index];
            return result ? [{ ...each, result }] : [];
          }),
        );
        return;
      }
      setFailure(wholeFailure(response.status, error));
    } catch {
      setFailure("sendFailed");
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  return (
    <>
      <h3 className="font-display text-section font-bold text-navy-600 italic">
        {t("reviewHeading")}
      </h3>
      <Card emphasis>
        {rows.map(({ person, draft, result }) => {
          const id = person.personId;
          const name = `${person.firstName} ${person.lastName}`;
          const club = person.clubs.find((each) => each.id === draft.clubId);
          const warnings = (result.warnings ?? [])
            .map(texts.warningText)
            .filter((text) => text !== null);
          return (
            <CardRow
              key={id}
              title={name}
              details={texts.entryName(draft.categoryId, draft.weightClass || null)}
              badge={
                result.status === "waitlisted" && (
                  <StatusBadge tone="warning" variant="chip">
                    {t("toWaitlist")}
                  </StatusBadge>
                )
              }
            >
              <dl className="flex flex-col gap-1 text-meta text-ink">
                {person.clubs.length > 0 && (
                  <Detail label={t("club")}>
                    {draft.clubId === NO_CLUB ? t("noClub") : club?.name}
                  </Detail>
                )}
                <Detail label={t("contactHeading")}>
                  {[draft.phone.trim(), draft.email.trim()].filter(Boolean).join(" · ")}
                </Detail>
                {options.extraFields.map((field) => {
                  const value = draft.extras[field.key];
                  const option = field.options?.find(({ fi }) => fi === value);
                  const text =
                    field.type === "checkbox"
                      ? t(value === true ? "yes" : "no")
                      : option
                        ? inLocale(option, locale).text
                        : value;
                  return (
                    text && (
                      <Detail key={field.key} label={inLocale(field.label, locale).text}>
                        {text}
                      </Detail>
                    )
                  );
                })}
              </dl>
              {result.outcome === "failed" && (
                <Notice tone="error" size="compact" title={t("cannotRegister")}>
                  {t(`failure.${failureReason(result.problem)}`)}
                </Notice>
              )}
              {warnings.length > 0 && (
                <Notice
                  tone="warning"
                  size="compact"
                  title={t(needsAcceptance(result) ? "warningTitle" : "noteTitle")}
                >
                  {warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </Notice>
              )}
              {needsAcceptance(result) && (
                <Checkbox
                  label={t("accept", { name })}
                  name={`accept-${id}`}
                  isSelected={accepted.has(id)}
                  onChange={(isSelected) => {
                    setAccepted((before) => {
                      const next = new Set(before);
                      if (isSelected) next.add(id);
                      else next.delete(id);
                      return next;
                    });
                  }}
                  {...(askAcceptance && !accepted.has(id)
                    ? { errorMessage: t("acceptRequired") }
                    : {})}
                />
              )}
            </CardRow>
          );
        })}
      </Card>
      {fee && (
        <p className="text-meta text-muted lg:hidden">
          {t("fee")}: <span lang={fee.finnishOnly ? "fi" : undefined}>{fee.text}</span>
        </p>
      )}
      {failure && (
        <Notice tone="error" size="compact" isLive title={t(failure)}>
          {failure === "sendFailed" && t("sendFailedText")}
        </Notice>
      )}
      <ActionBar
        summary={
          <span role="status">
            {refused.length > 0
              ? t("fixFirst")
              : askAcceptance && unaccepted.length > 0
                ? t("acceptFirst")
                : null}
          </span>
        }
      >
        <Button variant="secondary" onPress={onBack} isDisabled={isSending}>
          {t("back")}
        </Button>
        {refused.length === 0 && (
          <Button onPress={() => void send()} isDisabled={isSending}>
            {isSending ? t("sending") : t("confirm", { count: rows.length })}
          </Button>
        )}
      </ActionBar>
    </>
  );
}

/** Why the whole request was refused. */
function wholeFailure(status: number, problem: { code: string } | undefined): Failure {
  // An answer from outside the API, such as a gateway's, has no problem.
  return problem?.code === "registration_not_open"
    ? "closed"
    : status === 404
      ? "denied"
      : "sendFailed";
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}
