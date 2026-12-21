// "Lisää henkilö henkilöstöön" (F8-staff-add): a role, a search and the person chosen.
import { useRef, useState } from "react";
import { Button, Dialog, Notice, Select } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import type { StaffRole } from "../../lib/manage";
import { StaffCandidateSearch } from "./StaffCandidateSearch";

export interface AddStaffDialogProps {
  competitionId: string;
  /** The roles the user may give. */
  roles: readonly StaffRole[];
  /** The role the dialog starts with. */
  role: StaffRole;
  onClose: () => void;
  /** The person was added; the screen shows the list again. */
  onAdded: (accountId: string, role: StaffRole) => void;
}

export function AddStaffDialog({
  competitionId,
  roles,
  role: first,
  onClose,
  onAdded,
}: AddStaffDialogProps) {
  const t = useTranslations("manage.staff");
  const call = useAuthorized();
  const [role, setRole] = useState<StaffRole>(first);
  const [account, setAccount] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<
    "exists" | "unknown" | "denied" | "failed" | "pick" | null
  >(null);
  const key = useRef({ id: "", key: "" });

  async function add() {
    if (pending) return;
    if (!account) {
      setFailure("pick");
      return;
    }
    const id = `${account} ${role}`;
    if (key.current.id !== id) key.current = { id, key: crypto.randomUUID() };
    setPending(true);
    setFailure(null);
    try {
      const { response } = await call((headers) =>
        browserApi.POST("/competitions/{competitionId}/staff", {
          headers,
          params: {
            path: { competitionId },
            header: { "Idempotency-Key": key.current.key },
          },
          body: { accountId: account, role },
        }),
      );
      if (response.ok) onAdded(account, role);
      else if (response.status === 409) setFailure("exists");
      else if (response.status === 422) setFailure("unknown");
      else if (response.status === 403 || response.status === 404) setFailure("denied");
      else setFailure("failed");
    } catch {
      setFailure("failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("dialog.title")}
      closeLabel={t("dialog.close")}
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            {t("dialog.cancel")}
          </Button>
          <Button isDisabled={pending} onPress={() => void add()}>
            {t("dialog.confirm", { role: t(`roleInto.${role}`) })}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4 wrap-anywhere">
        <Select
          name="role"
          label={t("dialog.role")}
          value={role}
          onChange={(value) => {
            setRole(value as StaffRole);
            setFailure(null);
          }}
          options={roles.map((value) => ({ value, label: t(`roleName.${value}`) }))}
          description={t(
            roles.includes("competition_manager") ? "dialog.roleHelp" : "dialog.roleHelpLimited",
          )}
        />
        <StaffCandidateSearch
          competitionId={competitionId}
          selected={account}
          onSelect={setAccount}
        />
        <p className="text-meta text-muted">{t("dialog.notice")}</p>
        {failure && (
          <Notice
            tone="error"
            size="compact"
            title={failure === "pick" ? t("dialog.pick") : t(`failures.${failure}`)}
            isLive
          />
        )}
      </div>
    </Dialog>
  );
}
