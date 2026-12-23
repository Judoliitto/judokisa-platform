// Withdrawing an entry (features/registration.md §5 "Withdraw", BR-REG-019). It is final, so it
// is asked first.
import { useState } from "react";
import { ConfirmDialog } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { failureReason, type FailureReason } from "../../lib/entry-submission";
import { participantNames, type Entry } from "../../lib/my-registrations";
import { useEntryTexts } from "../registration/entry-texts";

export function WithdrawDialog({
  entry,
  onClose,
  onWithdrawn,
  onStale,
  onRefused,
}: {
  entry: Entry;
  onClose: () => void;
  onWithdrawn: (entry: Entry) => void;
  /** The entry has changed since the list was read, so nothing was withdrawn. */
  onStale: () => void;
  /** It can't be withdrawn any more, so the list is out of date. */
  onRefused: (reason: FailureReason) => void;
}) {
  const t = useTranslations("myRegistrations");
  const { entryName } = useEntryTexts({ categories: [entry.category], extraFields: [] });
  const call = useAuthorized();
  const [isPending, setPending] = useState(false);
  const [hasFailed, setFailed] = useState(false);

  async function withdraw() {
    if (isPending) return;
    setPending(true);
    setFailed(false);
    try {
      const { data, error, response } = await call((headers) =>
        browserApi.POST("/entries/{entryId}/withdraw", {
          headers,
          params: { path: { entryId: entry.id }, header: { "If-Match": entry.version } },
        }),
      );
      if (data) onWithdrawn(data);
      else if (response.status === 412) onStale();
      else {
        const reason = failureReason(error);
        if (reason === "other") setFailed(true);
        else onRefused(reason);
      }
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
      title={t("withdrawTitle", {
        name: `${participantNames(entry)}, ${entryName(entry.categoryId, entry.weightClass)}`,
      })}
      closeLabel={t("close")}
      cancelLabel={t("keep")}
      confirmLabel={t("withdrawConfirm")}
      isPending={isPending}
      onConfirm={() => void withdraw()}
    >
      <p>{entry.competition.name}</p>
      <p>{t("withdrawText")}</p>
      {hasFailed && (
        <p role="alert" className="text-error-fg">
          {t("withdrawFailed")}
        </p>
      )}
    </ConfirmDialog>
  );
}
