// Stepping down as a guardian and cancelling one's own request (BR-ID-039, BR-ID-040). Both end
// something, so both are asked first, saying what ends. Both are `revokeDelegation`.
import { useState } from "react";
import { ConfirmDialog } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { revokeOutcome, type RevokeOutcome } from "../../lib/my-people";

export interface Revoking {
  kind: "stepDown" | "cancel";
  delegationId: string;
  version: string;
  /** The person's full name; for a request, as the caller typed it. */
  name: string;
}

export function RevokeDialog({
  revoking,
  onClose,
  onDone,
}: {
  revoking: Revoking;
  onClose: () => void;
  /** It was ended, or the list is out of date. */
  onDone: (outcome: Exclude<RevokeOutcome, "failed">) => void;
}) {
  const t = useTranslations("myPeople");
  const call = useAuthorized();
  const [isPending, setPending] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const { kind, delegationId, version, name } = revoking;

  async function revoke() {
    if (isPending) return;
    setPending(true);
    setFailed(false);
    try {
      const { response } = await call((headers) =>
        browserApi.POST("/delegations/{delegationId}/revoke", {
          headers,
          params: { path: { delegationId }, header: { "If-Match": version } },
        }),
      );
      const outcome = revokeOutcome(response.status);
      if (outcome === "failed") setFailed(true);
      else onDone(outcome);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      isOpen
      onOpenChange={onClose}
      tone="danger"
      title={t(`${kind}.title`)}
      closeLabel={t("close")}
      cancelLabel={t(`${kind}.keep`)}
      confirmLabel={t(`${kind}.confirm`)}
      isPending={isPending}
      onConfirm={() => void revoke()}
    >
      <p className="font-bold">{name}</p>
      <p>{t(`${kind}.text`)}</p>
      {hasFailed && (
        <p role="alert" className="text-error-fg">
          {t(`${kind}.failed`)}
        </p>
      )}
    </ConfirmDialog>
  );
}
