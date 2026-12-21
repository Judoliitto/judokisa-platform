// The three questions of the status panel: publish, cancel, complete (F8-publish-dialog,
// F8-cancel-dialog, F8-complete-dialog). Each is final (BR-CMP-020 to BR-CMP-022).
import { useEffect, useState, type ReactNode } from "react";
import { BilingualField, ConfirmDialog, Notice } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../../i18n/locale";
import { browserApi } from "../../lib/api";
import { formatDateRange, formatFinnishDay, formatFinnishTime } from "../../lib/dates";
import { dayText, statusActions, type ManagedCompetition } from "../../lib/manage";
import { useManagedCompetition, useVersionedSave } from "../../lib/managed-competition";
import { ConflictNotice } from "../ConflictNotice";

export type StatusAction = "publish" | "cancel" | "complete";
type Failure = "incomplete" | "status" | "notEnded" | "denied" | "failed";

interface Props {
  competition: ManagedCompetition;
  today: string;
  action: StatusAction | null;
  onClose: () => void;
  /** The change was saved; the panel shows the new status. */
  onDone: (action: StatusAction) => void;
}

export function StatusDialogs({ competition, today, action, onClose, onDone }: Props) {
  const t = useTranslations("manage.status");
  const locale = useLocale();
  const { reload } = useManagedCompetition();
  const { save, pending, conflict, reloadAfterConflict } = useVersionedSave();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [reason, setReason] = useState({ fi: "", en: "" });
  const [reasonError, setReasonError] = useState(false);

  // Whatever closes a question, the next one starts clean.
  useEffect(() => {
    if (action === null) {
      setFailure(null);
      setReasonError(false);
      setReason({ fi: "", en: "" });
    }
  }, [action]);

  async function run(which: StatusAction) {
    if (pending) return;
    setFailure(null);
    const id = { competitionId: competition.id };
    const result = await save((headers, ifMatch) => {
      const options = { headers, params: { path: id, header: { "If-Match": ifMatch } } };
      if (which === "publish") {
        return browserApi.POST("/competitions/{competitionId}/publish", options);
      }
      if (which === "complete") {
        return browserApi.POST("/competitions/{competitionId}/complete", options);
      }
      return browserApi.POST("/competitions/{competitionId}/cancel", {
        ...options,
        body: { reason: { fi: reason.fi.trim(), en: reason.en.trim() || null } },
      });
    });
    if (result.outcome === "saved") onDone(which);
    else if (result.outcome === "conflict") return;
    else if (result.outcome === "denied") setFailure("denied");
    else if (result.outcome === "invalid") {
      // The notice says the details were refreshed: read them again. If that closes the
      // question, the notice goes with it.
      setFailure("incomplete");
      await reload();
    } else {
      setFailure(
        result.code === "competition_not_ended"
          ? "notEnded"
          : result.code === "invalid_status_change"
            ? "status"
            : "failed",
      );
      if (result.code === "invalid_status_change") await reload();
    }
  }

  const common = {
    isOpen: action !== null,
    onOpenChange: (open: boolean) => {
      if (!open) {
        setFailure(null);
        setReasonError(false);
        onClose();
      }
    },
    isPending: pending,
  };
  const notices: ReactNode = (
    <>
      {conflict && (
        <ConflictNotice
          onReload={() => {
            void reloadAfterConflict();
          }}
        />
      )}
      {failure && <Notice tone="error" size="compact" title={t(`failures.${failure}`)} isLive />}
    </>
  );
  const name = competition.name;

  if (action === "publish") {
    const p = "publishDialog";
    const address = `judokisa.fi${pathInLocale(`/kilpailut/${competition.slug}`, locale)}`;
    const [opens, closes] = [competition.registrationOpensAt, competition.registrationClosesAt];
    const range =
      opens && closes
        ? t(`${p}.timeRange`, {
            from: formatFinnishDay(opens),
            fromTime: formatFinnishTime(opens, locale),
            to: formatFinnishDay(closes),
            toTime: formatFinnishTime(closes, locale),
          })
        : "";
    const rows: [string, string][] = [
      [
        t(`${p}.competition`),
        [
          formatDateRange(competition.startsOn, competition.endsOn, locale),
          competition.venueName,
          competition.city,
        ]
          .filter(Boolean)
          .join(" · "),
      ],
      [t(`${p}.registration`), range],
      [t(`${p}.categories`), String(competition.categories.length)],
    ];
    return (
      <ConfirmDialog
        {...common}
        title={t(`${p}.title`, { name })}
        closeLabel={t(`${p}.close`)}
        cancelLabel={t(`${p}.back`)}
        confirmLabel={t(`${p}.confirm`)}
        onConfirm={() => {
          void run("publish");
        }}
      >
        <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
          <p className="wrap-anywhere">{t(`${p}.text`, { address })}</p>
          <dl className="flex flex-col gap-1">
            {rows.map(([term, value]) => (
              <div key={term} className="flex flex-wrap gap-x-3">
                <dt className="text-muted">{term}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <Notice tone="info" size="compact" title={t(`${p}.noticeTitle`)}>
            {t(`${p}.noticeText`)}
          </Notice>
          {notices}
        </div>
      </ConfirmDialog>
    );
  }

  if (action === "cancel") {
    const p = "cancelDialog";
    const published = competition.publishedAt !== null;
    const entries = competition.categories.reduce((sum, item) => sum + item.registeredCount, 0);
    return (
      <ConfirmDialog
        {...common}
        tone="danger"
        title={t(`${p}.title`, { name })}
        closeLabel={t(`${p}.close`)}
        cancelLabel={t(`${p}.back`)}
        confirmLabel={t(`${p}.confirm`)}
        typed={{
          expected: name,
          label: t(`${p}.typedLabel`),
          hint: t(`${p}.typedHint`, { name }),
          matchText: t(`${p}.typedMatch`),
        }}
        onConfirm={() => {
          if (!reason.fi.trim()) {
            setReasonError(true);
            return;
          }
          void run("cancel");
        }}
      >
        <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
          <Notice
            tone={published ? "warning" : "info"}
            size="compact"
            title={published ? t(`${p}.publishedTitle`, { entries }) : t(`${p}.draftTitle`)}
          >
            {published ? t(`${p}.publishedText`) : t(`${p}.draftText`)}
          </Notice>
          <BilingualField
            label={t(`${p}.reasonLabel`)}
            labelHidden
            multiline
            isRequired
            optionalText={t(`${p}.optional`)}
            missingHint={t(`${p}.missingEn`)}
            description={published ? t(`${p}.reasonHintPublic`) : t(`${p}.reasonHintDraft`)}
            finnish={{
              name: "reason-fi",
              label: t(`${p}.reasonFi`),
              value: reason.fi,
              onChange: (fi) => {
                setReason({ ...reason, fi });
                setReasonError(false);
              },
              errorMessage: reasonError ? t(`${p}.required`) : undefined,
            }}
            english={{
              name: "reason-en",
              label: t(`${p}.reasonEn`),
              value: reason.en,
              onChange: (en) => {
                setReason({ ...reason, en });
              },
            }}
          />
          <p>
            <strong>{t(`${p}.final`)}</strong> {t(`${p}.finalText`)}
          </p>
          {notices}
        </div>
      </ConfirmDialog>
    );
  }

  if (action === "complete") {
    const p = "completeDialog";
    const { autoCompletes } = statusActions(competition, today);
    return (
      <ConfirmDialog
        {...common}
        title={t(`${p}.title`, { name })}
        closeLabel={t(`${p}.close`)}
        cancelLabel={t(`${p}.back`)}
        confirmLabel={t(`${p}.confirm`)}
        onConfirm={() => {
          void run("complete");
        }}
      >
        <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
          <p>
            {competition.endsOn === today
              ? t(`${p}.today`, { date: dayText(today) })
              : t(`${p}.past`, { date: dayText(competition.endsOn) })}
          </p>
          <ul className="list-disc pl-5">
            <li>{t(`${p}.closes`)}</li>
            <li>{t(`${p}.credentials`)}</li>
            <li>{t(`${p}.past2`)}</li>
          </ul>
          <Notice tone="info" size="compact" title={t(`${p}.noticeTitle`)}>
            {t(`${p}.noticeText`, { auto: dayText(autoCompletes) })}
          </Notice>
          {notices}
        </div>
      </ConfirmDialog>
    );
  }
  return null;
}
