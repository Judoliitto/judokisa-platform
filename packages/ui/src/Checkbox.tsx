import { Check } from "lucide-react";
import { CheckboxButton, CheckboxField, FieldError, Text } from "react-aria-components";
import { DESCRIPTION, ERROR } from "./field-parts.tsx";

export interface CheckboxProps {
  /** The visible label, from the message catalogue. */
  label: string;
  /** The form field name and the value sent when checked. */
  name?: string;
  value?: string;
  isSelected?: boolean;
  defaultSelected?: boolean;
  onChange?: (isSelected: boolean) => void;
  isRequired?: boolean;
  isDisabled?: boolean;
  /** A hint below. Read with the checkbox. */
  description?: string | undefined;
  /** Why the choice is not accepted. Shown below and marks it invalid. */
  errorMessage?: string | undefined;
}

/** A checkbox with its label to the right; the row is the touch target (design-system.md §5). */
export function Checkbox({ label, description, errorMessage, ...props }: CheckboxProps) {
  return (
    <CheckboxField
      {...props}
      isInvalid={errorMessage !== undefined}
      className="flex min-w-0 flex-col items-start gap-1"
    >
      <CheckboxButton className="group flex min-h-11 cursor-pointer items-center gap-3 font-body text-body text-ink data-disabled:cursor-not-allowed data-disabled:text-disabled">
        <span
          aria-hidden="true"
          className="flex size-5 shrink-0 items-center justify-center rounded-sm border-2 border-border-strong bg-bg text-on-navy group-data-disabled:border-line group-data-focus-visible:focus-ring group-data-invalid:border-error-fg group-data-selected:border-navy-600 group-data-selected:bg-navy-600"
        >
          <Check className="invisible size-4 group-data-selected:visible" strokeWidth={3} />
        </span>
        <span>{label}</span>
      </CheckboxButton>
      {description && (
        <Text slot="description" className={DESCRIPTION}>
          {description}
        </Text>
      )}
      <FieldError className={ERROR}>{errorMessage}</FieldError>
    </CheckboxField>
  );
}
