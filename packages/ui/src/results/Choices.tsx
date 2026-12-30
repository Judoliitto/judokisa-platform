import { ToggleButton } from "react-aria-components";
import { cx } from "../classes.ts";

export interface ChoicesProps {
  /** Names the group. */
  label: string;
  items: readonly { id: string; label: string }[];
  selected: string;
  onSelect: (id: string) => void;
  /** segment: one box, skewed as segmented controls are. chip: rounded choices that wrap. */
  variant: "segment" | "chip";
}

/** One of a few views of the same results, as toggle buttons. */
export function Choices({ label, items, selected, onSelect, variant }: ChoicesProps) {
  const isSegment = variant === "segment";
  return (
    <div
      role="group"
      aria-label={label}
      className={cx(
        isSegment
          ? "inline-flex max-w-full skew-control flex-wrap overflow-hidden rounded-sm border-outline border-navy-600 shadow-control"
          : "flex flex-wrap gap-2",
      )}
    >
      {items.map((item) => (
        <ToggleButton
          key={item.id}
          isSelected={item.id === selected}
          onChange={() => {
            onSelect(item.id);
          }}
          className={cx(
            "inline-flex min-h-11 cursor-pointer items-center px-4 font-semibold wrap-anywhere",
            isSegment
              ? "text-navy-600 data-selected:bg-navy-600 data-selected:text-on-navy data-focus-visible:-outline-offset-4 data-selected:data-focus-visible:outline-bg"
              : "rounded-full border-outline border-border-strong bg-bg shadow-control data-selected:border-navy-600 data-selected:bg-navy-600 data-selected:text-on-navy",
          )}
        >
          <span className={cx(isSegment && "unskew-control")}>{item.label}</span>
        </ToggleButton>
      ))}
    </div>
  );
}
