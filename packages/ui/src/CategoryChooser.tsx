import { useId, useState } from "react";
import { Notice } from "./Notice.tsx";
import { Select, type SelectOption, type SelectOptionGroup } from "./Select.tsx";

export interface CategoryOption {
  id: string;
  /** Code and name, e.g. "P11 · U11 pojat". */
  label: string;
  /** Null when it can't be told, e.g. without a date of birth. */
  eligible: boolean | null;
  /** Why the person isn't eligible, or what is unknown, shown while this one is chosen. */
  warnings?: readonly string[] | undefined;
  /** E.g. "Sarja on täynnä. Eetu siirtyy jonotuslistalle.", shown while this one is chosen. */
  waitlistNote?: string | undefined;
}

export interface CategoryChooserLabels {
  /** "Sarja". */
  label: string;
  /** The first option while nothing is chosen, e.g. "Valitse sarja". */
  placeholder: string;
  /** The two groups of the list, e.g. "Sopivat sarjat" and "Muut sarjat". */
  eligibleGroup: string;
  otherGroup: string;
  /** Marks the proposed category, in the list and under it, e.g. "Ehdotettu". */
  proposed: string;
  /** The title of the warning, e.g. "Sarja ei vastaa tietoja". */
  warningTitle: string;
  /** The title of the full category notice, e.g. "Sarja on täynnä". */
  waitlistTitle: string;
}

export interface CategoryChooserProps {
  labels: CategoryChooserLabels;
  /** In the order shown: eligible first (BR-REG-008). The chooser groups, never reorders. */
  categories: readonly CategoryOption[];
  /** The chosen category's ID; "" or left out for none. */
  value?: string | undefined;
  defaultValue?: string | undefined;
  onChange?: (id: string) => void;
  proposedId?: string | null | undefined;
  /** Why it is proposed, e.g. "Tallennettu oletussarja.". Shown beside the mark. */
  proposedNote?: string | undefined;
  /** The form field name. */
  name: string;
  /** A hint under the list. */
  description?: string | undefined;
  errorMessage?: string | undefined;
}

/**
 * Choosing a category (design-system.md §5; features/registration.md §5): the proposal marked,
 * the eligible ones first, and an ineligible choice warned about but never refused
 * (BR-REG-007). The warning is read with the list and announced when it appears.
 */
export function CategoryChooser({
  labels,
  categories,
  value,
  defaultValue,
  onChange,
  proposedId,
  proposedNote,
  name,
  description,
  errorMessage,
}: CategoryChooserProps) {
  const id = useId();
  const noticesId = `${id}-notices`;
  const [own, setOwn] = useState(defaultValue ?? "");
  const chosenId = value ?? own;
  const chosen = categories.find((category) => category.id === chosenId);
  const isProposed = chosen !== undefined && chosen.id === proposedId;

  const option = (category: CategoryOption): SelectOption => ({
    value: category.id,
    label: category.id === proposedId ? `${category.label} – ${labels.proposed}` : category.label,
  });
  const eligible = categories.filter((category) => category.eligible === true);
  const others = categories.filter((category) => category.eligible !== true);
  const isGrouped = eligible.length > 0 && others.some((category) => category.eligible === false);
  const options: (SelectOption | SelectOptionGroup)[] = [
    ...(chosen === undefined ? [{ value: "", label: labels.placeholder }] : []),
    ...(isGrouped
      ? [
          { label: labels.eligibleGroup, options: eligible.map(option) },
          { label: labels.otherGroup, options: others.map(option) },
        ]
      : categories.map(option)),
  ];
  const warnings = chosen?.warnings ?? [];

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Select
        label={labels.label}
        name={name}
        options={options}
        value={chosen?.id ?? ""}
        onChange={(next) => {
          setOwn(next);
          onChange?.(next);
        }}
        describedBy={noticesId}
        {...(description !== undefined && { description })}
        {...(errorMessage !== undefined && { errorMessage })}
      />
      {isProposed && (
        <p className="flex flex-wrap items-center gap-2 text-meta font-semibold text-success-fg">
          <span className="rounded-sm bg-success-bg px-2 py-1 text-label font-bold">
            {labels.proposed}
          </span>
          {proposedNote}
        </p>
      )}
      {/* In the page before its content, so that screen readers announce a new warning. Never
          display:none, which would take it out of the accessibility tree: while empty it only
          cancels the column's gap. */}
      <div id={noticesId} role="status" className="flex flex-col gap-2 empty:-mt-2">
        {warnings.length > 0 && (
          <Notice tone="warning" size="compact" title={labels.warningTitle}>
            {warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </Notice>
        )}
        {chosen?.waitlistNote !== undefined && (
          <Notice tone="warning" size="compact" title={labels.waitlistTitle}>
            {chosen.waitlistNote}
          </Notice>
        )}
      </div>
    </div>
  );
}
