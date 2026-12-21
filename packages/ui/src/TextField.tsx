import type { LucideIcon } from "lucide-react";
import {
  FieldError,
  Input,
  Label,
  Text,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from "react-aria-components";
import { cx } from "./classes.ts";

export interface TextFieldProps extends Omit<
  AriaTextFieldProps,
  "className" | "style" | "children" | "type"
> {
  /** The visible label, from the message catalogue. */
  label: string;
  /**
   * `search` for a search box: the keyboard offers "search" and Escape clears it. `email` for
   * an email address: the keyboard offers "@".
   */
  type?: "text" | "search" | "email";
  /** A hint below the field, e.g. the date format. Read with the field. */
  description?: string;
  /** Why the value is not accepted. Shown below the field and marks it invalid. */
  errorMessage?: string;
  /** An icon at the start of the field, e.g. Search. Decorative. */
  icon?: LucideIcon;
}

/**
 * A single-line text field with a visible label (design-system.md §5). Its border is
 * `border-strong`, which identifies the control (3:1, Q91). Works in a plain GET form.
 */
export function TextField({
  label,
  type = "text",
  icon: Icon,
  description,
  errorMessage,
  ...props
}: TextFieldProps) {
  return (
    <AriaTextField
      {...props}
      type={type}
      isInvalid={errorMessage !== undefined || props.isInvalid === true}
      className="flex min-w-0 flex-col gap-1"
    >
      <Label className="text-label font-semibold tracking-wide text-muted uppercase">{label}</Label>
      <span className="relative flex">
        {Icon && (
          <Icon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-navy-600"
          />
        )}
        <Input
          className={cx(
            "min-h-11 w-full min-w-0 rounded-sm border-outline border-border-strong bg-bg px-3 py-2 font-body text-body text-ink",
            "data-hovered:border-navy-600 [&::-webkit-search-cancel-button]:cursor-pointer",
            "data-invalid:border-error-fg",
            Icon && "pl-10",
          )}
        />
      </span>
      {description && (
        <Text slot="description" className="text-meta text-muted">
          {description}
        </Text>
      )}
      <FieldError className="text-meta font-semibold text-error-fg">{errorMessage}</FieldError>
    </AriaTextField>
  );
}
