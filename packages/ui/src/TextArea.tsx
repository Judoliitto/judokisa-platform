import type { Ref } from "react";
import {
  FieldError,
  Label,
  Text,
  TextArea as AriaTextArea,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from "react-aria-components";
import { DESCRIPTION, ERROR, LabelText, type FieldLabelProps } from "./field-parts.tsx";

export interface TextAreaProps
  extends Omit<AriaTextFieldProps, "className" | "style" | "children" | "type">, FieldLabelProps {
  /** The visible label, from the message catalogue. */
  label: string;
  labelTone?: "muted" | "navy";
  /** The height in lines; the user can drag it taller. */
  rows?: number;
  placeholder?: string | undefined;
  /** The language of the value, for spelling and speech. */
  lang?: string;
  description?: string | undefined;
  /** Why the value is not accepted. Shown below the field and marks it invalid. */
  errorMessage?: string | undefined;
  /** The text box itself, e.g. to move the focus to it. */
  textAreaRef?: Ref<HTMLTextAreaElement>;
}

/** A multi-line TextField with the same label, hint and error (design-system.md §5). */
export function TextArea({
  label,
  labelTone,
  note,
  flag,
  rows = 3,
  placeholder,
  description,
  errorMessage,
  lang,
  textAreaRef,
  ...props
}: TextAreaProps) {
  return (
    <AriaTextField
      {...props}
      isInvalid={errorMessage !== undefined || props.isInvalid === true}
      className="flex min-w-0 flex-col gap-1"
    >
      <Label>
        <LabelText label={label} note={note} flag={flag} tone={labelTone ?? "muted"} />
      </Label>
      <AriaTextArea
        {...(textAreaRef && { ref: textAreaRef })}
        {...(lang && { lang })}
        rows={rows}
        {...(placeholder && { placeholder })}
        className="w-full min-w-0 resize-y rounded-sm border-outline border-border-strong bg-bg px-3 py-2 font-body text-body text-ink placeholder:text-muted data-disabled:bg-neutral-bg data-hovered:border-navy-600 data-invalid:border-error-fg"
      />
      {description && (
        <Text slot="description" className={DESCRIPTION}>
          {description}
        </Text>
      )}
      <FieldError className={ERROR}>{errorMessage}</FieldError>
    </AriaTextField>
  );
}
