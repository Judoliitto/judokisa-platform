import { useId, type ReactNode } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { cx } from "./classes.ts";

export type ButtonVariant =
  "primary" | "secondary" | "secondary-on-navy" | "accent" | "danger" | "danger-outline" | "text";

export interface ButtonProps extends Omit<AriaButtonProps, "className" | "style" | "children"> {
  /**
   * primary: navy, skewed. secondary: outlined; secondary-on-navy the same on a navy surface.
   * accent: sky call to action on navy.
   * danger and danger-outline: what cannot be undone, e.g. cancelling a competition.
   * text: underlined text without a box, for a small action beside other text.
   */
  variant?: ButtonVariant;
  children: ReactNode;
  /**
   * A short line under the label. The label stays the button's accessible name, and this is its
   * accessible description.
   */
  description?: string | undefined;
  /**
   * Why the button can't be used now. When given, the button is disabled, the reason is shown
   * under it and is the button's accessible description. To point at a reason shown elsewhere,
   * use `isDisabled` and `aria-describedby`.
   */
  disabledReason?: string | undefined;
}

// Skewed variants counter-skew their content so the text stays upright (BR-UI-007).
const VARIANTS: Record<ButtonVariant, { box: string; description: string; skewed: boolean }> = {
  primary: {
    box: "bg-navy-600 text-on-navy shadow-control data-hovered:bg-navy-800 data-pressed:bg-navy-800",
    description: "text-on-navy-muted",
    skewed: true,
  },
  secondary: {
    box: "rounded-sm border-outline border-navy-600 bg-bg text-navy-600 shadow-control data-hovered:bg-surface data-pressed:bg-surface",
    description: "text-muted",
    skewed: false,
  },
  "secondary-on-navy": {
    box: "rounded-sm border-outline border-on-navy bg-navy-600 text-on-navy data-hovered:bg-navy-800 data-pressed:bg-navy-800",
    description: "text-on-navy-muted",
    skewed: false,
  },
  accent: {
    box: "bg-sky-500 text-navy-800 shadow-control data-hovered:bg-sky-300 data-pressed:bg-sky-300",
    description: "text-navy-800",
    skewed: true,
  },
  danger: {
    box: "bg-error-fg text-on-navy shadow-control data-hovered:underline data-pressed:underline",
    description: "text-on-navy",
    skewed: true,
  },
  "danger-outline": {
    box: "rounded-sm border-outline border-error-fg bg-bg text-error-fg shadow-control data-hovered:bg-error-bg data-pressed:bg-error-bg",
    description: "text-error-fg",
    skewed: false,
  },
  text: {
    box: "text-navy-600 underline underline-offset-2 data-hovered:text-navy-800 data-pressed:text-navy-800",
    description: "text-muted",
    skewed: false,
  },
};

const DISABLED =
  "data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:bg-neutral-bg data-disabled:text-disabled data-disabled:shadow-none";

/** A button: an action on this page. For going somewhere, use Link. */
export function Button({
  variant = "primary",
  children,
  description,
  disabledReason,
  ...props
}: ButtonProps) {
  const { box, description: descriptionColour, skewed } = VARIANTS[variant];
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const reasonId = `${id}-reason`;
  const describedBy = [
    props["aria-describedby"],
    description && descriptionId,
    disabledReason && reasonId,
  ]
    .filter(Boolean)
    .join(" ");
  const button = (
    <AriaButton
      {...props}
      {...(disabledReason && { isDisabled: true })}
      {...(description && {
        ...(!props["aria-labelledby"] && !props["aria-label"] && { "aria-labelledby": labelId }),
      })}
      {...(describedBy && { "aria-describedby": describedBy })}
      className={cx(
        "inline-flex min-h-11 cursor-pointer items-center justify-center py-2 font-body text-body font-semibold",
        variant !== "text" && "px-5",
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
  if (!disabledReason) return button;
  return (
    <span className="flex min-w-0 flex-col gap-1">
      {button}
      <span id={reasonId} className="text-meta text-muted">
        {disabledReason}
      </span>
    </span>
  );
}
