// Stepping down as a delegate and cancelling one's own request (BR-ID-039, BR-ID-040). Both end
// something, so both are asked first, saying what ends. Both are `revokeDelegation`.
import { useState } from "react";
import { ConfirmDialog } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import {
  revokeOutcome,
  stepDownText,
  type MyPerson,
  type RevokeOutcome,
} from "../../lib/my-people";

export type Revoking = (
  { kind: "stepDown"; relationship: MyPerson["relationship"] } | { kind: "cancel" }
) & {
  delegationId: string;
  version: string;
  /** The person's full name; for a request, as the caller typed it. */
  name: string;
};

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
  const { delegationId, version, name } = revoking;
  const text = (part: "title" | "text" | "confirm" | "failed") =>
    t(revoking.kind === "stepDown" ? stepDownText(revoking.relationship, part) : `cancel.${part}`);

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
      title={text("title")}
      closeLabel={t("close")}
      cancelLabel={t(`${revoking.kind}.keep`)}
      confirmLabel={text("confirm")}
      isPending={isPending}
      onConfirm={() => void revoke()}
    >
      <p className="font-bold">{name}</p>
      <p>{text("text")}</p>
      {hasFailed && (
        <p role="alert" className="text-error-fg">
          {text("failed")}
        </p>
      )}
    </ConfirmDialog>
  );
}
