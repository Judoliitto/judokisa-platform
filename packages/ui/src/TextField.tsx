import { useId } from "react";
import { CircleCheck, type LucideIcon } from "lucide-react";
import {
  FieldError,
  Input,
  Label,
  Text,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from "react-aria-components";
import { cx } from "./classes.ts";
import {
  BOX,
  BOX_INPUT,
  DESCRIPTION,
  ERROR,
  LabelText,
  type FieldLabelProps,
} from "./field-parts.tsx";

export interface TextFieldProps
  extends Omit<AriaTextFieldProps, "className" | "style" | "children" | "type">, FieldLabelProps {
  /** The visible label, from the message catalogue. */
  label: string;
  /** Keeps the label for screen readers only, when a group around the field names it. */
  labelHidden?: boolean;
  labelTone?: "muted" | "navy";
  /**
   * `search` for a search box: the keyboard offers "search" and Escape clears it. `email` for
   * an email address: the keyboard offers "@". `tel` for a phone number: the number keys.
   */
  type?: "text" | "search" | "email" | "tel";
  placeholder?: string | undefined;
  /** The language of the value, for spelling and speech. */
  lang?: string;
  /** A hint below the field, e.g. the date format. Read with the field. */
  description?: string | undefined;
  /** Why the value is not accepted. Shown below the field and marks it invalid. */
  errorMessage?: string | undefined;
  /** An icon at the start of the field, e.g. Search. Decorative. */
  icon?: LucideIcon;
  /** Fixed text before the value, e.g. "judokisa.fi/kilpailut/". Read with the field. */
  textBefore?: string | undefined;
  /** A unit or other fixed text after the value, e.g. "min". Read with the field. */
  textAfter?: string | undefined;
  /**
   * A check mark and a word after an accepted value, e.g. "YouTube". Not shown with an error.
   * Announced when it appears.
   */
  successText?: string | undefined;
}

/**
 * A single-line text field with a visible label (design-system.md §5). Its border is
 * `border-strong`, which identifies the control (3:1, Q91). Works in a plain GET form.
 */
export function TextField({
  label,
  labelHidden,
  labelTone,
  note,
  flag,
  type = "text",
  placeholder,
  icon: Icon,
  textBefore,
  textAfter,
  successText,
  description,
  errorMessage,
  lang,
  ...props
}: TextFieldProps) {
  const id = useId();
  const success = errorMessage === undefined ? successText : undefined;
  const describedBy = [
    props["aria-describedby"],
    textBefore && `${id}-before`,
    textAfter && `${id}-after`,
    success && `${id}-success`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <AriaTextField
      {...props}
      {...(describedBy && { "aria-describedby": describedBy })}
      type={type}
      isInvalid={errorMessage !== undefined || props.isInvalid === true}
      className="flex min-w-0 flex-col gap-1"
    >
      <Label className={cx(labelHidden && "sr-only")}>
        <LabelText label={label} note={note} flag={flag} tone={labelTone ?? "muted"} />
      </Label>
      <span
        className={cx(
          BOX,
          "has-data-hovered:border-navy-600 has-data-invalid:border-error-fg has-data-disabled:bg-neutral-bg",
        )}
      >
        {Icon && <Icon aria-hidden="true" className="size-5 shrink-0 text-navy-600" />}
        {textBefore && (
          <span id={`${id}-before`} className="shrink-0 text-meta text-muted">
            {textBefore}
          </span>
        )}
        <Input
          {...(lang && { lang })}
          {...(placeholder && { placeholder })}
          className={cx(BOX_INPUT, "[&::-webkit-search-cancel-button]:cursor-pointer")}
        />
        {textAfter && (
          <span id={`${id}-after`} className="shrink-0 text-meta text-muted">
            {textAfter}
          </span>
        )}
        <span aria-live="polite" className="contents">
          {success && (
            <span
              id={`${id}-success`}
              className="inline-flex shrink-0 items-center gap-1 text-meta font-semibold text-success-fg"
            >
              <CircleCheck aria-hidden="true" className="size-5" />
              {success}
            </span>
          )}
        </span>
      </span>
      {description && (
        <Text slot="description" className={DESCRIPTION}>
          {description}
        </Text>
      )}
      <FieldError className={ERROR}>{errorMessage}</FieldError>
    </AriaTextField>
  );
}
