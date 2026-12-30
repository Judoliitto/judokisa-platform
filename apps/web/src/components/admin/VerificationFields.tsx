// The checks recorded by Administrators in the change history (BR-ADM-023 and BR-ADM-027).
import { useEffect, useRef } from "react";
import { RadioGroup, TextArea } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import {
  MAX_CHECK_NOTE,
  VERIFICATION_METHODS,
  type VerificationError,
  type VerificationInput,
  type VerificationMethod,
} from "../../lib/admin-verification";

export function VerificationFields({
  label,
  hint,
  example,
  value,
  onChange,
  error,
  attempt,
}: {
  label: string;
  hint: string;
  example: string;
  value: VerificationInput;
  onChange: (value: VerificationInput) => void;
  error: VerificationError | null;
  /** Each refused submission gets a new attempt so focus returns to the invalid field. */
  attempt: number;
}) {
  const t = useTranslations("admin.verification");
  const methods = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (error === "method")
      methods.current?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus();
    if (error === "note") note.current?.focus();
  }, [attempt, error]);

  return (
    <>
      <div ref={methods}>
        <RadioGroup
          label={label}
          description={hint}
          name="check"
          variant="tiles"
          isRequired
          options={VERIFICATION_METHODS.map((method) => ({
            value: method,
            label: t(`methods.${method}`),
          }))}
          value={value.method}
          onChange={(method) => {
            onChange({ ...value, method: method as VerificationMethod });
          }}
          errorMessage={error === "method" ? t("missingMethod") : undefined}
        />
      </div>
      <TextArea
        textAreaRef={note}
        label={t(value.method === "other" ? "requiredNote" : "optionalNote")}
        description={t("noteHint", { example })}
        rows={2}
        maxLength={MAX_CHECK_NOTE}
        isRequired={value.method === "other"}
        validationBehavior="aria"
        value={value.note}
        onChange={(text) => {
          onChange({ ...value, note: text });
        }}
        errorMessage={error === "note" ? t("missingNote") : undefined}
      />
    </>
  );
}
