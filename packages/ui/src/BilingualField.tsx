import { useId } from "react";
import { LabelText, type FieldLabelProps } from "./field-parts.tsx";
import { cx } from "./classes.ts";
import { TextArea } from "./TextArea.tsx";
import { TextField } from "./TextField.tsx";

export interface BilingualValue {
  /** The form field name. */
  name: string;
  /** The field's visible label, e.g. "Suomeksi" or "Kysymys suomeksi". */
  label: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  errorMessage?: string | undefined;
}

export interface BilingualFieldProps extends FieldLabelProps {
  /** The name of the pair, e.g. "Punnitus". */
  label: string;
  /** Keeps the pair's label for screen readers only, when the two labels say it all. */
  labelHidden?: boolean;
  finnish: BilingualValue;
  english: BilingualValue;
  /** "valinnainen": shown after the English label. */
  optionalText: string;
  /** Shown in the empty English field: what readers see without a translation. */
  missingHint: string;
  multiline?: boolean;
  /** The Finnish value is required. The English one never is. */
  isRequired?: boolean;
  /** A hint below the pair. */
  description?: string;
}

/**
 * One text in Finnish and, optionally, English (design-system.md §5, §4.15): side by side from
 * md, one under the other on the phone.
 */
export function BilingualField({
  label,
  labelHidden,
  note,
  flag,
  finnish,
  english,
  optionalText,
  missingHint,
  multiline = false,
  isRequired = false,
  description,
}: BilingualFieldProps) {
  const Field = multiline ? TextArea : TextField;
  const descriptionId = useId();
  const described = description ? { "aria-describedby": descriptionId } : {};
  const field = ({ value, defaultValue, onChange, errorMessage, ...rest }: BilingualValue) => ({
    ...rest,
    labelTone: "navy" as const,
    errorMessage,
    ...(value !== undefined && { value }),
    ...(defaultValue !== undefined && { defaultValue }),
    ...(onChange && { onChange }),
  });

  return (
    <fieldset className="flex min-w-0 flex-col gap-1">
      <legend className={cx("mb-1", labelHidden && "sr-only")}>
        <LabelText label={label} note={note} flag={flag} />
      </legend>
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        <Field
          {...field(finnish)}
          {...described}
          lang="fi"
          isRequired={isRequired}
          validationBehavior="aria"
        />
        <Field
          {...field(english)}
          {...described}
          lang="en"
          note={optionalText}
          placeholder={missingHint}
        />
      </div>
      {description && (
        <p id={descriptionId} className="text-meta text-muted">
          {description}
        </p>
      )}
    </fieldset>
  );
}
