import { useId, type ReactNode } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { cx } from "./classes.ts";

export type ButtonVariant = "primary" | "secondary" | "accent";

export interface ButtonProps extends Omit<AriaButtonProps, "className" | "style" | "children"> {
  /** primary: navy, skewed. secondary: outlined. accent: sky call to action on navy. */
  variant?: ButtonVariant;
  children: ReactNode;
  /**
   * A short line under the label. The label stays the button's accessible name, and this is its
   * accessible description.
   */
  description?: string | undefined;
}

// Skewed variants counter-skew their content so the text stays upright (BR-UI-007).
const VARIANTS: Record<ButtonVariant, { box: string; description: string; skewed: boolean }> = {
  primary: {
    box: "bg-navy-600 text-on-navy data-hovered:bg-navy-800 data-pressed:bg-navy-800",
    description: "text-on-navy-muted",
    skewed: true,
  },
  secondary: {
    box: "rounded-sm border-outline border-navy-600 bg-bg text-navy-600 data-hovered:bg-surface data-pressed:bg-surface",
    description: "text-muted",
    skewed: false,
  },
  accent: {
    box: "bg-sky-500 text-navy-800 data-hovered:bg-sky-300 data-pressed:bg-sky-300",
    description: "text-navy-800",
    skewed: true,
  },
};

const DISABLED =
  "data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-neutral-bg data-disabled:text-disabled";

/** A button: an action on this page. For going somewhere, use Link. */
export function Button({ variant = "primary", children, description, ...props }: ButtonProps) {
  const { box, description: descriptionColour, skewed } = VARIANTS[variant];
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  return (
    <AriaButton
      {...props}
      {...(description && {
        ...(!props["aria-labelledby"] && !props["aria-label"] && { "aria-labelledby": labelId }),
        "aria-describedby": [props["aria-describedby"], descriptionId].filter(Boolean).join(" "),
      })}
      className={cx(
        "inline-flex min-h-11 cursor-pointer items-center justify-center px-5 py-2 font-body text-body font-semibold",
        box,
        skewed && "skew-control",
        DISABLED,
      )}
    >
      <span
        className={cx(
          "inline-flex items-center",
          description ? "flex-col text-center" : "gap-2",
          skewed && "unskew-control",
        )}
      >
        {description ? (
          <>
            <span id={labelId}>{children}</span>
            <span
              id={descriptionId}
              className={cx(
                "text-meta font-normal wrap-anywhere hyphens-auto in-data-disabled:text-disabled",
                descriptionColour,
              )}
            >
              {description}
            </span>
          </>
        ) : (
          children
        )}
      </span>
    </AriaButton>
  );
}
