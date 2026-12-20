import { useId } from "react";
import { ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  /** The visible label, from the message catalogue. */
  label: string;
  /** The form field name. */
  name: string;
  options: readonly SelectOption[];
  /** The selected value; "" selects the first option when it has the value "". */
  defaultValue?: string;
  id?: string;
}

/**
 * A select with a visible label (design-system.md §5). A styled native `<select>`: the
 * browser's own picker is keyboard, screen-reader and touch friendly, it works in a plain
 * GET form before any JavaScript loads, and it adds no JavaScript to the page.
 */
export function Select({ label, name, options, defaultValue, id }: SelectProps) {
  const generated = useId();
  const selectId = id ?? generated;
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <label
        htmlFor={selectId}
        className="text-label font-semibold tracking-wide text-muted uppercase"
      >
        {label}
      </label>
      <span className="relative flex">
        <select
          id={selectId}
          name={name}
          defaultValue={defaultValue}
          className="min-h-11 w-full min-w-0 cursor-pointer appearance-none rounded-sm border-outline border-border-strong bg-bg py-2 pr-10 pl-3 font-body text-body font-semibold text-navy-600 hover:border-navy-600"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-navy-600"
        />
      </span>
    </span>
  );
}
