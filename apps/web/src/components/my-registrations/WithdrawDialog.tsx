// Withdrawing an entry (features/registration.md §5 "Withdraw", BR-REG-019). It is final, so it
// is asked first.
import { useState } from "react";
import { ConfirmDialog } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { failureReason, type FailureReason } from "../../lib/entry-submission";
import { participantNames, type Entry } from "../../lib/my-registrations";

export function WithdrawDialog({
  entry,
  onClose,
  onWithdrawn,
  onStale,
}: {
  entry: Entry;
  onClose: () => void;
  onWithdrawn: (entry: Entry) => void;
  /** The entry has changed since the list was read, so nothing was withdrawn. */
  onStale: () => void;
}) {
  const t = useTranslations("myRegistrations");
  const registration = useTranslations("registration");
  const call = useAuthorized();
  const [isPending, setPending] = useState(false);
  const [failure, setFailure] = useState<FailureReason | null>(null);

  async function withdraw() {
    if (isPending) return;
    setPending(true);
    setFailure(null);
    try {
      const { data, error, response } = await call((headers) =>
        browserApi.POST("/entries/{entryId}/withdraw", {
          headers,
          params: { path: { entryId: entry.id }, header: { "If-Match": entry.version } },
        }),
      );
      if (data) onWithdrawn(data);
      else if (response.status === 412) onStale();
      else setFailure(failureReason(error));
    } catch {
      setFailure("other");
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      isOpen
      onOpenChange={onClose}
      tone="danger"
      title={t("withdrawTitle", { name: participantNames(entry) })}
      closeLabel={t("close")}
      cancelLabel={t("keep")}
      confirmLabel={t("withdrawConfirm")}
      isPending={isPending}
      onConfirm={() => void withdraw()}
    >
      <p>{entry.competition.name}</p>
      <p>{t("withdrawText")}</p>
      {failure && (
        <p role="alert" className="text-error-fg">
          {failure === "other" ? t("withdrawFailed") : registration(`failure.${failure}`)}
        </p>
      )}
    </ConfirmDialog>
  );
}
