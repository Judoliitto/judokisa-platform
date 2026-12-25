import { SwitchButton, SwitchField, Text } from "react-aria-components";
import { cx } from "./classes.ts";
import { DESCRIPTION } from "./field-parts.tsx";

export interface SwitchProps {
  /** The visible label, from the message catalogue: what is on, e.g. "Julkinen kilpailijasivu". */
  label: string;
  /** What turning it off or on does. Read with the switch. */
  description?: string | undefined;
  /** The form field name, sent when on. */
  name?: string;
  isSelected?: boolean;
  defaultSelected?: boolean;
  onChange?: (isSelected: boolean) => void;
  isDisabled?: boolean;
}

/** A setting that is on or off, the switch at the end of its row (design-system.md §5). */
export function Switch({ label, description, ...props }: SwitchProps) {
  return (
    <SwitchField {...props} className="flex min-w-0 flex-col gap-1">
      <SwitchButton
        className={cx(
          "group flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 font-body text-body font-bold text-ink",
          "data-disabled:cursor-not-allowed data-disabled:text-disabled",
        )}
      >
        <span className="min-w-0">{label}</span>
        {/* The knob is a border, not a background: it stays visible in forced-colours mode. */}
        <span
          aria-hidden="true"
          className="flex h-6 w-12 shrink-0 items-center rounded-full border-2 border-border-strong bg-border-strong px-1 group-data-disabled:border-line group-data-disabled:bg-line group-data-focus-visible:focus-ring group-data-selected:justify-end group-data-selected:border-navy-600 group-data-selected:bg-navy-600"
        >
          <span className="size-0 rounded-full border-8 border-bg" />
        </span>
      </SwitchButton>
      {description && (
        <Text slot="description" className={DESCRIPTION}>
          {description}
        </Text>
      )}
    </SwitchField>
  );
}
