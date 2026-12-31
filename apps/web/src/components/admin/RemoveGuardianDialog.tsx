import { useState } from "react";
import { ConfirmDialog, DialogSubject, Notice } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import type { UserLink, UserPage } from "../../lib/admin-person";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { fullName, revokeOutcome, type RevokeOutcome } from "../../lib/my-people";

type Removed = Exclude<RevokeOutcome, "failed">;

export function RemoveGuardianDialog({
  page,
  guardian,
  onClose,
  onChanged,
}: {
  page: UserPage;
  guardian: UserLink & { version: string };
  onClose: () => void;
  onChanged: (outcome: Removed) => Promise<void>;
}) {
  const t = useTranslations("admin.person.family.remove");
  const locale = useLocale();
  const call = useAuthorized();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const child = fullName(page.person);
  const name = fullName(guardian.person);
  const recipients = [t("removedGuardian")];
  if (
    page.delegates.some(
      ({ id, type, status }) => id !== guardian.id && type === "guardian" && status === "active",
    )
  )
    recipients.push(t("otherGuardians"));
  if (page.account?.status === "active") recipients.push(t("child"));

  async function remove() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const { response } = await call((headers) =>
        browserApi.POST("/delegations/{delegationId}/revoke", {
          headers,
          params: {
            path: { delegationId: guardian.id },
            header: { "If-Match": guardian.version },
          },
        }),
      );
      const outcome = revokeOutcome(response.status);
      if (outcome === "failed") setFailed(true);
      else await onChanged(outcome);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      isOpen
      onOpenChange={() => {
        if (!pending) onClose();
      }}
      tone="danger"
      isContentFocusable
      title={t("title")}
      closeLabel={t("close")}
      cancelLabel={t("cancel")}
      confirmLabel={t("action")}
      isPending={pending}
      onConfirm={() => void remove()}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <DialogSubject name={name} details={t("guardianRole")} />
        <DialogSubject name={child} details={t("childRole")} />
      </div>
      {guardian.leavesChildWithoutSupport && (
        <Notice tone="warning" size="compact" title={t("alone.title", { child })}>
          {t("alone.text")}
        </Notice>
      )}
      <ul className="flex list-disc flex-col gap-1 pl-5">
        <li>{t("rightsEnd", { guardian: name })}</li>
        <li>{t("entriesStay")}</li>
        {guardian.invalidatesClaimInvitation && <li>{t("invitationEnds")}</li>}
        <li>{t("told", { recipients: new Intl.ListFormat(locale).format(recipients) })}</li>
        <li>{t("requestAgain")}</li>
      </ul>
      {failed && <Notice tone="error" size="compact" title={t("failed")} isLive />}
    </ConfirmDialog>
  );
}
