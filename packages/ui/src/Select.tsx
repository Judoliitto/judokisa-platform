import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { cx } from "./classes.ts";
import { DESCRIPTION, ERROR, LabelText, type FieldLabelProps } from "./field-parts.tsx";

export interface SelectOption {
  value: string;
  label: string;
  /** The language of the label when it differs from the page's. */
  lang?: string | undefined;
}

/** Options under a common label (`<optgroup>`). */
export interface SelectOptionGroup {
  label: string;
  options: readonly SelectOption[];
}

export interface SelectProps extends FieldLabelProps {
  /** A hint below the select. Read with it. */
  description?: string;
  /** The visible label, from the message catalogue. */
  label: string;
  /** Keeps the label for screen readers only, when the first option tells what it chooses. */
  labelHidden?: boolean;
  /** The form field name. */
  name: string;
  options: readonly (SelectOption | SelectOptionGroup)[];
  /** IDs of text elsewhere that is read with the select, e.g. a warning about the choice. */
  describedBy?: string;
  /** The selected value; "" selects the first option when it has the value "". */
  defaultValue?: string;
  /** The selected value when the screen keeps it; use with `onChange`. */
  value?: string;
  onChange?: (value: string) => void;
  id?: string;
  /** Why the choice is not accepted. Shown below the select and marks it invalid. */
  errorMessage?: string;
}

function renderOption(option: SelectOption) {
  return (
    <option key={option.value} value={option.value} lang={option.lang}>
      {option.label}
    </option>
  );
}

/**
 * A select with a visible label (design-system.md §5). A styled native `<select>`: the
 * browser's own picker is keyboard, screen-reader and touch friendly, it works in a plain
 * GET form before any JavaScript loads, and it adds no JavaScript to the page.
 */
export function Select({
  label,
  labelHidden,
  note,
  flag,
  description,
  name,
  options,
  defaultValue,
  value,
  onChange,
  id,
  errorMessage,
  describedBy: otherDescribedBy,
}: SelectProps) {
  const generated = useId();
  const selectId = id ?? generated;
  const describedBy = [
    otherDescribedBy,
    description && `${selectId}-description`,
    errorMessage && `${selectId}-error`,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <label htmlFor={selectId} className={cx(labelHidden && "sr-only")}>
        <LabelText label={label} note={note} flag={flag} />
      </label>
      <span className="relative flex">
        <select
          id={selectId}
          name={name}
          defaultValue={defaultValue}
          value={value}
          onChange={
            onChange &&
            ((event) => {
              onChange(event.target.value);
            })
          }
          {...(errorMessage && { "aria-invalid": true })}
          {...(describedBy && { "aria-describedby": describedBy })}
          className="min-h-11 w-full min-w-0 cursor-pointer appearance-none rounded-sm border-outline border-border-strong bg-bg py-2 pr-10 pl-3 font-body text-body font-semibold text-navy-600 hover:border-navy-600 aria-invalid:border-error-fg"
        >
          {options.map((option) =>
            "options" in option ? (
              <optgroup key={option.label} label={option.label}>
                {option.options.map(renderOption)}
              </optgroup>
            ) : (
              renderOption(option)
            ),
          )}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-navy-600"
        />
      </span>
      {description && (
        <span id={`${selectId}-description`} className={DESCRIPTION}>
          {description}
        </span>
      )}
      {errorMessage && (
        <span id={`${selectId}-error`} className={ERROR}>
          {errorMessage}
        </span>
      )}
    </span>
  );
}
