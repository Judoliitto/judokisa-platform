import { useId, useRef, useState } from "react";
import { Button, Dialog, Notice, TextField } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { createAdminInvitation } from "../../lib/admin-account";
import { ageOn, type UserPage } from "../../lib/admin-person";
import {
  verificationCheck,
  type VerificationError,
  type VerificationInput,
} from "../../lib/admin-verification";
import { useAuthorized } from "../../lib/authorized";
import type { InviteError } from "../../lib/invitation";
import { fullName } from "../../lib/who-can-act";
import { VerificationFields } from "./VerificationFields";

type Refresh = "changed" | "ended" | "refused";
type Invitation = NonNullable<UserPage["claimInvitation"]>;

export function AdminInviteDialog({
  page,
  today,
  onClose,
  onCreated,
  onRefresh,
}: {
  page: UserPage;
  today: string;
  onClose: () => void;
  onCreated: (invitation: Invitation) => void;
  onRefresh: (outcome: Refresh) => Promise<boolean>;
}) {
  const t = useTranslations("admin.person.login.invitation");
  const formText = useTranslations("invitation.form");
  const call = useAuthorized();
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const retry = useRef({ body: "", key: "" });
  const busy = useRef(false);
  const [email, setEmail] = useState("");
  const [check, setCheck] = useState<VerificationInput>({ method: "", note: "" });
  const [emailError, setEmailError] = useState<InviteError | null>(null);
  const [verificationError, setVerificationError] = useState<VerificationError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<"failed" | "tooMany" | "guardian" | null>(null);
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState<Refresh | null>(null);
  const birth = page.person.dateOfBirth;
  const age = birth === null ? 0 : ageOn(birth, today);
  const name = fullName(page.person);

  function refuseEmail(error: InviteError) {
    setEmailError(error);
    field.current?.querySelector("input")?.focus();
  }

  function refuseVerification(error: VerificationError) {
    setVerificationError(error);
    setAttempt((n) => n + 1);
  }

  async function submit() {
    if (busy.current) return;
    if (!stale) {
      setEmailError(null);
      setVerificationError(null);
      if (!email.trim()) {
        refuseEmail("required");
        return;
      }
      const verification = verificationCheck(check);
      if ("field" in verification) {
        refuseVerification(verification.field);
        return;
      }
      const body = { email: email.trim(), ...verification.body };
      const serialized = JSON.stringify(body);
      if (retry.current.body !== serialized)
        retry.current = { body: serialized, key: crypto.randomUUID() };
      busy.current = true;
      setPending(true);
      setProblem(null);
      try {
        const outcome = await createAdminInvitation(call, page.person.id, body, retry.current.key);
        switch (outcome.kind) {
          case "done":
            onCreated(outcome.invitation);
            break;
          case "required":
          case "invalid":
          case "tooLong":
          case "inUse":
            refuseEmail(outcome.kind);
            break;
          case "verification":
            refuseVerification(outcome.field);
            break;
          case "changed":
          case "ended":
          case "refused":
            setStale(outcome.kind);
            break;
          default:
            setProblem(outcome.kind);
        }
      } finally {
        busy.current = false;
        setPending(false);
      }
      return;
    }
    busy.current = true;
    setPending(true);
    if (!(await onRefresh(stale))) setProblem("failed");
    busy.current = false;
    setPending(false);
  }

  return (
    <Dialog
      isOpen
      isContentFocusable
      onOpenChange={() => {
        if (!busy.current) onClose();
      }}
      title={formText("title", { name })}
      closeLabel={formText("close")}
      actions={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={pending}>
            {formText("cancel")}
          </Button>
          <Button type="submit" form={id} isPending={pending}>
            {stale ? t("refresh") : formText("submit")}
          </Button>
        </>
      }
    >
      <form
        id={id}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {stale ? (
          <Notice tone="warning" size="compact" title={t(stale)} isLive />
        ) : (
          <>
            <p>{formText("text", { name: page.person.firstName })}</p>
            {age < 18 && <p>{t("guardians")}</p>}
            {age >= 13 && age < 18 && <Notice tone="warning" size="compact" title={t("teen")} />}
            {page.claimInvitation && <Notice tone="info" size="compact" title={t("replacement")} />}
            <div ref={field}>
              <TextField
                label={formText("email")}
                name="email"
                type="email"
                autoComplete="off"
                isRequired
                autoFocus
                value={email}
                onChange={setEmail}
                description={formText("hint")}
                errorMessage={emailError ? formText(`errors.${emailError}`) : undefined}
              />
            </div>
            <VerificationFields
              label={t(age < 13 ? "checkChild" : "checkAddress")}
              hint={t(age < 13 ? "checkChildHint" : "checkAddressHint")}
              example={t(age < 13 ? "checkChildExample" : "checkAddressExample")}
              value={check}
              onChange={setCheck}
              error={verificationError}
              attempt={attempt}
            />
          </>
        )}
        {problem && (
          <Notice
            tone="error"
            size="compact"
            title={problem === "guardian" ? t("guardianPath") : formText(problem)}
            isLive
          />
        )}
      </form>
    </Dialog>
  );
}
