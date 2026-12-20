import type { LucideIcon } from "lucide-react";
import {
  Input,
  Label,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from "react-aria-components";
import { cx } from "./classes.ts";

export interface TextFieldProps extends Omit<
  AriaTextFieldProps,
  "className" | "style" | "children" | "type"
> {
  /** The visible label, from the message catalogue. */
  label: string;
  /** `search` for a search box: the keyboard offers "search" and Escape clears it. */
  type?: "text" | "search";
  /** An icon at the start of the field, e.g. Search. Decorative. */
  icon?: LucideIcon;
}

/**
 * A single-line text field with a visible label (design-system.md §5). Its border is
 * `border-strong`, which identifies the control (3:1, Q91). Works in a plain GET form.
 */
export function TextField({ label, type = "text", icon: Icon, ...props }: TextFieldProps) {
  return (
    <AriaTextField {...props} type={type} className="flex min-w-0 flex-col gap-1">
      <Label className="text-label font-semibold tracking-wide text-muted uppercase">{label}</Label>
      <span className="relative flex">
        {Icon && (
          <Icon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-navy-600"
          />
        )}
        <Input
          className={cx(
            "min-h-11 w-full min-w-0 rounded-sm border-outline border-border-strong bg-bg px-3 py-2 font-body text-body text-ink",
            "data-hovered:border-navy-600 [&::-webkit-search-cancel-button]:cursor-pointer",
            Icon && "pl-10",
          )}
        />
      </span>
    </AriaTextField>
  );
}
