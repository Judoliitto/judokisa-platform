// Approve or reject a request from Pyynnöt (BR-ADM-023 and BR-ADM-024).
import { useEffect, useId, useState } from "react";
import { Button, Dialog, DialogSubject, Notice } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import type { GuardianRequest } from "../../lib/admin-guardian-requests";
import {
  verificationCheck,
  type VerificationError,
  type VerificationInput,
} from "../../lib/admin-verification";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { fullName } from "../../lib/who-can-act";
import { VerificationFields } from "./VerificationFields";

export type GuardianDecision = "approve" | "reject";

export function GuardianRequestDialog({
  request,
  decision,
  onClose,
  onChanged,
}: {
  request: GuardianRequest;
  decision: GuardianDecision;
  onClose: () => void;
  /** A successful decision or the server saying the version can no longer be decided. */
  onChanged: (decision?: GuardianDecision) => void;
}) {
  const t = useTranslations("admin.requests");
  const call = useAuthorized();
  const [values, setValues] = useState<VerificationInput>({ method: "", note: "" });
  const [field, setField] = useState<VerificationError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<"stale" | "unavailable" | "failed" | null>(null);
  const closeId = useId();
  const canNoLongerDecide = outcome === "stale" || outcome === "unavailable";
  const requester = fullName(request.requester);
  const child = fullName(request.subject);
  const rejecting = decision === "reject";

  useEffect(() => {
    if (canNoLongerDecide) document.getElementById(closeId)?.focus();
  }, [canNoLongerDecide, closeId]);

  async function submit() {
    if (pending) return;
    const check = rejecting ? null : verificationCheck(values);
    if (check && "field" in check) {
      setField(check.field);
      setAttempt((n) => n + 1);
      return;
    }
    setOutcome(null);
    setPending(true);
    const params = { path: { delegationId: request.id }, header: { "If-Match": request.version } };
    try {
      const { response } = await call((headers) =>
        check
          ? browserApi.POST("/delegations/{delegationId}/approve", {
              headers,
              params,
              body: check.body,
            })
          : browserApi.POST("/delegations/{delegationId}/reject", { headers, params }),
      );
      if (response.ok) {
        onChanged(decision);
        return;
      }
      // A stale If-Match is refused before the API can distinguish a decision from expiry.
      if (response.status === 409 || response.status === 412) setOutcome("stale");
      else if (response.status === 403 || response.status === 404) setOutcome("unavailable");
      else setOutcome("failed");
    } catch {
      setOutcome("failed");
    }
    setPending(false);
  }

  function close() {
    if (pending) return;
    if (canNoLongerDecide) onChanged();
    else onClose();
  }

  return (
    <Dialog
      isOpen
      onOpenChange={close}
      title={canNoLongerDecide ? t("stale.title") : t(`${decision}.title`, { requester })}
      closeLabel={t("close")}
      role={rejecting && !canNoLongerDecide ? "alertdialog" : "dialog"}
      tone={rejecting && !canNoLongerDecide ? "danger" : "default"}
      actions={
        canNoLongerDecide ? (
          <Button id={closeId} onPress={close}>
            {t("close")}
          </Button>
        ) : (
          <>
            <Button variant="secondary" isDisabled={pending} onPress={close}>
              {t("cancel")}
            </Button>
            <Button
              variant={rejecting ? "danger" : "primary"}
              isPending={pending}
              onPress={() => void submit()}
            >
              {t(`${decision}.confirm`)}
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-3 md:grid-cols-2">
        <DialogSubject name={requester} details={t("requester")} />
        <DialogSubject
          name={child}
          details={
            <>
              <p>{t("child")}</p>
              <p>
                {t("childDetails", {
                  year: request.subject.birthYear ?? t("noBirthYear"),
                  club: request.subject.clubName ?? t("noClub"),
                })}
              </p>
            </>
          }
        />
      </div>
      {canNoLongerDecide ? (
        <>
          <Notice
            tone="warning"
            size="compact"
            title={t(outcome === "unavailable" ? "stale.unavailable" : "stale.notice")}
            isLive
          >
            {outcome === "stale" && t("stale.explanation")}
          </Notice>
          <p>{t("stale.refresh")}</p>
        </>
      ) : rejecting ? (
        <ul className="flex list-disc flex-col gap-1 pl-5">
          <li>{t("reject.tellRequester")}</li>
          <li>{t("reject.noAccess")}</li>
          <li>{t("reject.askAgain")}</li>
        </ul>
      ) : (
        <>
          <p>{t("approve.rights", { requester })}</p>
          <VerificationFields
            label={t("approve.check")}
            hint={t("approve.hint")}
            example={t("approve.example")}
            value={values}
            onChange={(next) => {
              setValues(next);
              setField(null);
            }}
            error={field}
            attempt={attempt}
          />
        </>
      )}
      {outcome === "failed" && (
        <Notice tone="error" size="compact" title={t("saveFailed")} isLive />
      )}
    </Dialog>
  );
}
