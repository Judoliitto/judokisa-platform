// Making an own-login invitation and cancelling one (features/identity-accounts.md §5, BR-ID-018,
// BR-ID-019; the mockup F4-invite-*). Nothing here says that a message was sent (ADR-0012).
import { useId, useRef, useState } from "react";
import { Button, ConfirmDialog, Dialog, TextField } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { createInvitation, revokeInvitationOutcome, type InviteError } from "../../lib/invitation";
import { type MyPerson } from "../../lib/my-people";

const FIELD_ERRORS: readonly string[] = ["required", "invalid", "tooLong", "inUse"];

export function InviteDialog({
  entry,
  onClose,
  onDone,
}: {
  entry: MyPerson;
  onClose: () => void;
  /** The invitation was made, or the card is out of date. */
  onDone: (outcome: "done" | "changed" | "ended" | "refused") => void;
}) {
  const t = useTranslations("invitation.form");
  const call = useAuthorized();
  const form = useId();
  const [email, setEmail] = useState("");
  const [isPending, setPending] = useState(false);
  const [error, setError] = useState<InviteError | null>(null);
  const [problem, setProblem] = useState<"failed" | "tooMany" | null>(null);
  // The same key for a retry of the same address (BR-API-005), a new one for another.
  const key = useRef({ email: "", value: "" });
  const field = useRef<HTMLDivElement>(null);
  const { firstName } = entry.person;

  async function submit() {
    if (isPending) return;
    setPending(true);
    setError(null);
    setProblem(null);
    if (key.current.email !== email.trim() || !key.current.value) {
      key.current = { email: email.trim(), value: crypto.randomUUID() };
    }
    const outcome = await createInvitation(call, entry.person.id, email, key.current.value);
    setPending(false);
    if (FIELD_ERRORS.includes(outcome)) {
      setError(outcome as InviteError);
      field.current?.querySelector("input")?.focus();
    } else if (outcome === "failed" || outcome === "tooMany") {
      // A failed request is not remembered, so the next one gets its own key.
      key.current.value = "";
      setProblem(outcome);
    } else {
      onDone(outcome as "done" | "changed" | "ended" | "refused");
    }
  }

  return (
    <Dialog
      isOpen
      onOpenChange={onClose}
      title={t("title", { name: firstName })}
      closeLabel={t("close")}
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" form={form} isPending={isPending}>
            {t("submit")}
          </Button>
        </>
      }
    >
      <p>
        {t("text", { name: firstName })}
        {entry.relationship === "guardian" && ` ${t("stays")}`}
      </p>
      <form
        id={form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div ref={field}>
          <TextField
            label={t("email")}
            name="email"
            type="email"
            autoComplete="off"
            isRequired
            autoFocus
            value={email}
            onChange={setEmail}
            description={t("hint")}
            {...(error && { errorMessage: t(`errors.${error}`) })}
          />
        </div>
      </form>
      {problem && (
        <p role="alert" className="text-error-fg">
          {t(problem)}
        </p>
      )}
    </Dialog>
  );
}

export function RevokeInvitationDialog({
  invitationId,
  name,
  onClose,
  onDone,
}: {
  invitationId: string;
  /** The invited person's full name. */
  name: string;
  onClose: () => void;
  /** It was cancelled, or the screen is out of date. */
  onDone: (outcome: "done" | "ended" | "refused") => void;
}) {
  const revokeText = useTranslations("invitation.revokeDialog");
  const call = useAuthorized();
  const [isPending, setPending] = useState(false);
  const [hasFailed, setFailed] = useState(false);

  async function revoke() {
    if (isPending) return;
    setPending(true);
    setFailed(false);
    try {
      const { response } = await call((headers) =>
        browserApi.POST("/claim-invitations/{invitationId}/revoke", {
          headers,
          params: { path: { invitationId } },
        }),
      );
      const outcome = revokeInvitationOutcome(response.status);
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
      title={revokeText("title")}
      closeLabel={revokeText("close")}
      cancelLabel={revokeText("keep")}
      confirmLabel={revokeText("confirm")}
      isPending={isPending}
      onConfirm={() => void revoke()}
    >
      <p className="font-bold">{name}</p>
      <p>{revokeText("text")}</p>
      {hasFailed && (
        <p role="alert" className="text-error-fg">
          {revokeText("failed")}
        </p>
      )}
    </ConfirmDialog>
  );
}
