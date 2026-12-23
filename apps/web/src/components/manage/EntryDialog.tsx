// Editing one entry as the competition's organizer (features/registration-organizers.md
// BR-REG-103): category, weight class, the competition's extra fields and the contact details,
// and withdrawing, which is asked first. What can be changed follows the API's canChange* flags.
import { useState } from "react";
import { Button, Checkbox, ConfirmDialog, Dialog, Notice, Select, TextField } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { failureReason, type EntryWarning } from "../../lib/entry-submission";
import type { ManagedCompetition } from "../../lib/manage";
import { organizerDraft, organizerPatch, type CompetitionEntry } from "../../lib/organizer-entries";
import { emailProblem, isNumber } from "../../lib/registration";
import { ExtraInput } from "../registration/PersonForm";
import { useEntryTexts } from "../registration/entry-texts";
import { EntryChips } from "./EntryChips";

type Failure = { reason: ReturnType<typeof failureReason> } | "conflict" | null;

export function EntryDialog({
  competition,
  entry,
  name,
  onClose,
  onSaved,
  onWithdrawn,
  onReload,
}: {
  competition: ManagedCompetition;
  entry: CompetitionEntry;
  /** "Lehtinen Eetu". */
  name: string;
  onClose: () => void;
  onSaved: () => void;
  onWithdrawn: () => void;
  /** The entry has changed since the list was read: read it again. */
  onReload: () => void;
}) {
  const t = useTranslations("manage.competitors");
  const registration = useTranslations("registration");
  const call = useAuthorized();
  const { categoryName, weightName, entryName, warningText } = useEntryTexts(competition);
  const [draft, setDraft] = useState(() => organizerDraft(entry));
  const [isAsking, setAsking] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [warnings, setWarnings] = useState<readonly EntryWarning[]>([]);
  const [isAccepted, setAccepted] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [withdrawFailure, setWithdrawFailure] = useState<"conflict" | "failed" | null>(null);
  const [isPending, setPending] = useState(false);

  // As it is stored, not as chosen in the form: one person can have entries in several categories.
  const named = `${name}, ${entryName(entry.category.id, entry.weightClass)}`;
  const category = competition.categories.find(({ id }) => id === draft.categoryId);
  const weightClasses = category?.weightClasses ?? [];
  const emailError = entry.canChangeContact && showProblems ? emailProblem(draft.email) : null;
  const weightMissing =
    entry.canChangeCategory && weightClasses.length > 0 && draft.weightClass === "";
  const numberWrong =
    entry.canChangeCategory &&
    competition.extraFields.some((field) => {
      const value = draft.extras[field.key];
      return field.type === "number" && typeof value === "string" && value && !isNumber(value);
    });

  async function save() {
    if (isPending) return;
    setFailure(null);
    setShowProblems(true);
    if (weightMissing || numberWrong || (entry.canChangeContact && emailProblem(draft.email))) {
      return;
    }
    if (warnings.length > 0 && !isAccepted) return;
    const patch = organizerPatch(entry, draft, competition.extraFields, warnings.length > 0);
    if (!patch) {
      onClose();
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
      if (saved) onSaved();
      else if (response.status === 412) setFailure("conflict");
      else if (error.code === "eligibility_warning") {
        setWarnings(error.errors ?? []);
      } else setFailure({ reason: failureReason(error) });
    } catch {
      setFailure({ reason: "other" });
    } finally {
      setPending(false);
    }
  }

  async function withdraw() {
    if (isPending) return;
    setPending(true);
    setWithdrawFailure(null);
    try {
      const { data: withdrawn, response } = await call((headers) =>
        browserApi.POST("/entries/{entryId}/withdraw", {
          headers,
          params: { path: { entryId: entry.id }, header: { "If-Match": entry.version } },
        }),
      );
      if (withdrawn) onWithdrawn();
      else setWithdrawFailure(response.status === 412 ? "conflict" : "failed");
    } catch {
      setWithdrawFailure("failed");
    } finally {
      setPending(false);
    }
  }

  if (isAsking) {
    return (
      <ConfirmDialog
        isOpen
        onOpenChange={() => {
          // After a conflict the entry shown is old: read it again.
          if (withdrawFailure === "conflict") onReload();
          setWithdrawFailure(null);
          setAsking(false);
        }}
        tone="danger"
        title={t("withdraw.title", { name: named })}
        closeLabel={t("dialog.close")}
        cancelLabel={t("withdraw.keep")}
        confirmLabel={t("withdraw.confirm")}
        isPending={isPending}
        onConfirm={() => void withdraw()}
      >
        <p>{t("withdraw.text")}</p>
        {withdrawFailure && (
          <p role="alert" className="text-error-fg">
            {t(`withdraw.${withdrawFailure}`)}
          </p>
        )}
      </ConfirmDialog>
    );
  }

  const registeredBy = t("dialog.registeredBy", {
    club: entry.club?.name ?? "",
    name: entry.registeredBy.name,
    via: t(`via.${entry.registeredBy.via}`),
  }).replace(/^ · /, "");
  const canSave = entry.canChangeCategory || entry.canChangeContact;

  return (
    <Dialog
      isOpen
      onOpenChange={onClose}
      title={named}
      closeLabel={t("dialog.close")}
      actions={
        <>
          {entry.canWithdraw && (
            <span className="flex flex-col lg:mr-auto">
              <Button
                variant="danger-outline"
                onPress={() => {
                  setAsking(true);
                }}
              >
                {t("dialog.withdraw")}
              </Button>
            </span>
          )}
          <Button variant="secondary" onPress={onClose}>
            {t("dialog.cancel")}
          </Button>
          {canSave && (
            <Button onPress={() => void save()} isPending={isPending}>
              {t("dialog.save")}
            </Button>
          )}
        </>
      }
    >
      <p className="text-meta text-muted">{registeredBy}</p>
      <div className="flex flex-wrap gap-2">
        <EntryChips entry={entry} withStatus />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {entry.canChangeCategory && (
          <>
            <Select
              label={t("dialog.category")}
              name="category"
              value={draft.categoryId}
              onChange={(categoryId) => {
                const next = competition.categories.find(({ id }) => id === categoryId);
                const classes = next?.weightClasses ?? [];
                setWarnings([]);
                setAccepted(false);
                setDraft((before) => ({
                  ...before,
                  categoryId,
                  weightClass: classes.includes(before.weightClass) ? before.weightClass : "",
                }));
              }}
              options={competition.categories
                .filter(({ entryType }) => entryType === entry.category.entryType)
                .map(({ id }) => ({ value: id, label: categoryName(id) ?? "" }))}
            />
            {weightClasses.length > 0 && (
              <Select
                label={t("dialog.weightClass")}
                name="weight"
                value={draft.weightClass}
                onChange={(weightClass) => {
                  setDraft((before) => ({ ...before, weightClass }));
                }}
                options={[
                  ...(draft.weightClass === ""
                    ? [{ value: "", label: registration("chooseWeightClass") }]
                    : []),
                  ...weightClasses.map((label) => ({ value: label, label: weightName(label) })),
                ]}
                {...(showProblems && weightMissing
                  ? { errorMessage: registration("weightRequired") }
                  : {})}
              />
            )}
            {competition.extraFields.map((field) => (
              <ExtraInput
                key={field.key}
                id={`entry-${field.key}`}
                field={field}
                value={draft.extras[field.key]}
                isMissing={false}
                onChange={(value) => {
                  setDraft((before) => ({
                    ...before,
                    extras: { ...before.extras, [field.key]: value },
                  }));
                }}
              />
            ))}
          </>
        )}
        {entry.canChangeContact && (
          <>
            <TextField
              label={t("dialog.email")}
              name="email"
              type="email"
              isRequired
              validationBehavior="aria"
              value={draft.email}
              onChange={(email) => {
                setDraft((before) => ({ ...before, email }));
              }}
              {...(emailError
                ? {
                    errorMessage: registration(
                      emailError === "required" ? "emailRequired" : "emailInvalid",
                    ),
                  }
                : {})}
            />
            <TextField
              label={t("dialog.phone")}
              note={t("dialog.optional")}
              name="phone"
              type="tel"
              value={draft.phone}
              onChange={(phone) => {
                setDraft((before) => ({ ...before, phone }));
              }}
            />
          </>
        )}
      </div>
      <p className="text-meta text-muted">{t("dialog.identity")}</p>
      {warnings.length > 0 && (
        <>
          <Notice tone="warning" size="compact" isLive title={registration("warningTitle")}>
            {warnings.map((warning) => (
              <p key={warning.code}>{warningText(warning)}</p>
            ))}
          </Notice>
          <Checkbox
            label={registration("accept", { name })}
            name="accept"
            isSelected={isAccepted}
            onChange={setAccepted}
            {...(showProblems && !isAccepted
              ? { errorMessage: registration("acceptRequired") }
              : {})}
          />
        </>
      )}
      {failure === "conflict" ? (
        <Notice
          tone="error"
          size="compact"
          isLive
          title={t("dialog.conflict")}
          actions={
            <Button variant="secondary" onPress={onReload}>
              {t("dialog.reload")}
            </Button>
          }
        />
      ) : (
        failure && (
          <Notice tone="error" size="compact" isLive title={t("dialog.saveFailed")}>
            {registration(`failure.${failure.reason}`)}
          </Notice>
        )
      )}
    </Dialog>
  );
}
