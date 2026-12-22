import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import {
  CheckboxButton,
  CheckboxField,
  CheckboxGroup,
  FieldError,
  Label,
  Text,
} from "react-aria-components";
import { cx } from "./classes.ts";
import { DESCRIPTION, ERROR } from "./field-parts.tsx";

export interface PersonOption {
  id: string;
  name: string;
  /** A line under the name, e.g. "Huoltaja · s. 2017 · Vantaan Jukara". */
  details?: string | undefined;
  /** A chip at the end of the row, e.g. "Jo ilmoitettu". It doesn't disable the row. */
  mark?: string | undefined;
  /** The person can't be chosen. Say why in `details` or `mark`. */
  isDisabled?: boolean;
}

export interface PersonPickerProps {
  /** The question, e.g. "Kenet ilmoitat?". */
  label: string;
  /** A hint under the question, e.g. "Voit valita useamman henkilön.". */
  description?: string | undefined;
  persons: readonly PersonOption[];
  /** The chosen persons' IDs. */
  value?: readonly string[];
  defaultValue?: readonly string[];
  onChange?: (ids: string[]) => void;
  /** The form field name; each chosen person is sent as its ID. */
  name?: string;
  /** Why the choice is not accepted, e.g. nobody is chosen. */
  errorMessage?: string | undefined;
  /** Under the list, e.g. an "Add a child" link. */
  footer?: ReactNode;
}

/**
 * Choosing one or more persons: myself, my children and others I act for, or club members
 * (design-system.md §5; features/registration.md §5 "Choose persons"). Each row is one
 * checkbox, named by the person and described by the details and mark.
 */
export function PersonPicker({
  label,
  description,
  persons,
  value,
  defaultValue,
  onChange,
  name,
  errorMessage,
  footer,
}: PersonPickerProps) {
  const id = useId();
  return (
    <CheckboxGroup
      {...(value && { value: [...value] })}
      {...(defaultValue && { defaultValue: [...defaultValue] })}
      {...(onChange && { onChange })}
      {...(name && { name })}
      isInvalid={errorMessage !== undefined}
      className="flex min-w-0 flex-col gap-2"
    >
      <Label className="font-display text-section font-bold text-navy-600 italic wrap-anywhere hyphens-auto">
        {label}
      </Label>
      {description && (
        <Text slot="description" className={DESCRIPTION}>
          {description}
        </Text>
      )}
      <div className="flex flex-col gap-2">
        {persons.map((person) => {
          const nameId = `${id}-${person.id}-name`;
          const detailsId = `${id}-${person.id}-details`;
          const markId = `${id}-${person.id}-mark`;
          const describedBy = [person.details && detailsId, person.mark && markId]
            .filter(Boolean)
            .join(" ");
          return (
            <CheckboxField
              key={person.id}
              value={person.id}
              isDisabled={person.isDisabled === true}
              aria-labelledby={nameId}
              {...(describedBy && { "aria-describedby": describedBy })}
              className="flex min-w-0"
            >
              <CheckboxButton
                className={cx(
                  "group flex min-h-14 w-full min-w-0 cursor-pointer items-center gap-4 rounded-sm border-outline border-border bg-bg px-4 py-3",
                  "data-hovered:border-navy-600 data-selected:border-navy-600 data-selected:bg-sky-50 data-selected:shadow-selected",
                  "data-focus-visible:focus-ring data-invalid:border-error-fg",
                  "data-disabled:cursor-not-allowed data-disabled:border-line",
                )}
              >
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-sm border-2 border-border-strong bg-bg text-on-navy group-data-disabled:border-line group-data-invalid:border-error-fg group-data-selected:border-navy-600 group-data-selected:bg-navy-600"
                >
                  <Check className="invisible size-4 group-data-selected:visible" strokeWidth={3} />
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="flex min-w-0 flex-1 basis-20 flex-col wrap-anywhere">
                    <span
                      id={nameId}
                      className="text-athlete font-bold text-ink group-data-disabled:text-disabled"
                    >
                      {person.name}
                    </span>
                    {person.details && (
                      <span id={detailsId} className="text-meta text-muted">
                        {person.details}
                      </span>
                    )}
                  </span>
                  {person.mark && (
                    <span
                      id={markId}
                      className="rounded-sm bg-neutral-bg px-2 py-1 text-label font-bold text-neutral-fg"
                    >
                      {person.mark}
                    </span>
                  )}
                </span>
              </CheckboxButton>
            </CheckboxField>
          );
        })}
      </div>
      <FieldError className={ERROR}>{errorMessage}</FieldError>
      {footer}
    </CheckboxGroup>
  );
}
