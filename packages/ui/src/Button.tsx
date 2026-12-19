import type { ReactNode } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { cx } from "./classes.ts";

export type ButtonVariant = "primary" | "secondary" | "accent";

export interface ButtonProps extends Omit<AriaButtonProps, "className" | "style" | "children"> {
  /** primary: navy, skewed. secondary: outlined. accent: sky call to action on navy. */
  variant?: ButtonVariant;
  children: ReactNode;
}

// Skewed variants counter-skew their content so the text stays upright (BR-UI-007).
const VARIANTS: Record<ButtonVariant, { box: string; skewed: boolean }> = {
  primary: {
    box: "bg-navy-600 text-on-navy data-hovered:bg-navy-800 data-pressed:bg-navy-800",
    skewed: true,
  },
  secondary: {
    box: "rounded-sm border-outline border-navy-600 bg-bg text-navy-600 data-hovered:bg-surface data-pressed:bg-surface",
    skewed: false,
  },
  accent: {
    box: "bg-sky-500 text-navy-800 data-hovered:bg-sky-300 data-pressed:bg-sky-300",
    skewed: true,
  },
};

const DISABLED =
  "data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-neutral-bg data-disabled:text-disabled";

/** A button: an action on this page. For going somewhere, use Link. */
export function Button({ variant = "primary", children, ...props }: ButtonProps) {
  const { box, skewed } = VARIANTS[variant];
  return (
    <AriaButton
      {...props}
      className={cx(
        "inline-flex min-h-11 cursor-pointer items-center justify-center px-5 py-2 font-body text-body font-semibold",
        box,
        skewed && "skew-control",
        DISABLED,
      )}
    >
      <span className={cx("inline-flex items-center gap-2", skewed && "unskew-control")}>
        {children}
      </span>
    </AriaButton>
  );
}
