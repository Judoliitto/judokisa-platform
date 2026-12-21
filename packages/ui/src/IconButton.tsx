import type { LucideIcon } from "lucide-react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { cx } from "./classes.ts";

export type IconButtonVariant = "plain" | "on-navy";

export interface IconButtonProps extends Omit<
  AriaButtonProps,
  "className" | "style" | "children" | "aria-label"
> {
  /** The accessible name, from the message catalogue. Required: the icon has no text. */
  label: string;
  icon: LucideIcon;
  variant?: IconButtonVariant;
}

const VARIANTS: Record<IconButtonVariant, string> = {
  plain: "text-navy-600 data-hovered:bg-surface data-pressed:bg-sky-50",
  "on-navy": "text-on-navy data-hovered:bg-navy-800 data-pressed:bg-navy-800",
};

/** A button with only an icon. At least 44 × 44 px (BR-UI-007). */
export function IconButton({ label, icon: Icon, variant = "plain", ...props }: IconButtonProps) {
  return (
    <AriaButton
      {...props}
      aria-label={label}
      className={cx(
        "inline-flex size-11 cursor-pointer items-center justify-center rounded-sm",
        VARIANTS[variant],
        "data-disabled:cursor-not-allowed data-disabled:text-disabled",
        // A button that does nothing for now but keeps the focus (ReorderableList).
        "aria-disabled:cursor-not-allowed aria-disabled:text-disabled",
      )}
    >
      <Icon aria-hidden="true" className="size-6" />
    </AriaButton>
  );
}
