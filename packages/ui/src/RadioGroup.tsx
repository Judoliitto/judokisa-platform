import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import {
  FieldError,
  Label,
  RadioButton,
  RadioField,
  RadioGroup as AriaRadioGroup,
  Text,
} from "react-aria-components";
import { cx } from "./classes.ts";
import { DESCRIPTION, ERROR, LabelText, type FieldLabelProps } from "./field-parts.tsx";

export interface RadioOption {
  value: string;
  label: string;
  /** A second line in the option. It is the option's accessible description. */
  description?: string;
  /** A decorative picture of the choice, e.g. a video layout. */
  picture?: ReactNode;
  isDisabled?: boolean;
}

/**
 * list: one under another. pills: side by side, wrapping. tiles: cards, two across from md.
 * pictures: small cards with the picture over the label, for choices told apart by the picture.
 */
export type RadioGroupVariant = "list" | "pills" | "tiles" | "pictures";

export interface RadioGroupProps extends FieldLabelProps {
  /** The visible label of the group, from the message catalogue. */
  label: string;
  options: readonly RadioOption[];
  variant?: RadioGroupVariant;
  /** The form field name. */
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  isRequired?: boolean;
  isDisabled?: boolean;
  description?: string | undefined;
  /** Why the choice is not accepted. Shown below and marks the group invalid. */
  errorMessage?: string | undefined;
}

const LAYOUTS: Record<RadioGroupVariant, string> = {
  list: "flex flex-col gap-2",
  pills: "flex flex-row flex-wrap gap-2",
  tiles: "grid grid-cols-1 gap-2 md:grid-cols-2",
  pictures: "grid grid-cols-pictures gap-2 lg:grid-cols-4",
};

/** One choice of a few (design-system.md §5). Arrow keys move and choose. */
export function RadioGroup({
  label,
  note,
  flag,
  options,
  variant = "list",
  description,
  errorMessage,
  ...props
}: RadioGroupProps) {
  const id = useId();
  return (
    <AriaRadioGroup
      {...props}
      isInvalid={errorMessage !== undefined}
      className="flex min-w-0 flex-col gap-1"
    >
      <Label>
        <LabelText label={label} note={note} flag={flag} />
      </Label>
      <div className={LAYOUTS[variant]}>
        {options.map((option, index) => {
          const labelId = `${id}-${String(index)}-label`;
          const descriptionId = `${id}-${String(index)}-description`;
          return (
            <RadioField
              key={option.value}
              value={option.value}
              isDisabled={option.isDisabled === true}
              aria-labelledby={labelId}
              {...(option.description && { "aria-describedby": descriptionId })}
              className="flex min-w-0"
            >
              <RadioButton
                className={cx(
                  "group flex min-h-11 w-full min-w-0 cursor-pointer border-outline border-border-strong bg-bg font-body text-ink",
                  variant === "pictures"
                    ? "relative flex-col items-center gap-1 rounded-lg px-1 py-2 text-center text-meta"
                    : "gap-3 rounded-sm px-3 py-2 text-body",
                  variant === "pills" && "items-center",
                  (variant === "list" || variant === "tiles") && "items-start",
                  "data-hovered:border-navy-600 data-selected:border-navy-600 data-selected:bg-sky-50 data-selected:shadow-selected",
                  "data-focus-visible:focus-ring data-invalid:border-error-fg",
                  "data-disabled:cursor-not-allowed data-disabled:border-line data-disabled:text-disabled",
                )}
              >
                {variant === "pictures" ? (
                  <span
                    aria-hidden="true"
                    className="invisible absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-navy-600 text-on-navy group-data-selected:visible"
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-border-strong bg-bg group-data-selected:border-navy-600"
                  >
                    {/* A border, not a background: it stays visible in forced-colours mode. */}
                    <span className="invisible size-2 rounded-full border-4 border-navy-600 group-data-selected:visible" />
                  </span>
                )}
                {option.picture !== undefined && (
                  <span
                    aria-hidden="true"
                    className={cx("shrink-0", variant === "pictures" ? "flex" : "mt-1")}
                  >
                    {option.picture}
                  </span>
                )}
                <span className="flex max-w-full min-w-0 flex-col">
                  <span id={labelId} className="font-semibold">
                    {option.label}
                  </span>
                  {option.description && (
                    <span id={descriptionId} className="text-meta text-muted">
                      {option.description}
                    </span>
                  )}
                </span>
              </RadioButton>
            </RadioField>
          );
        })}
      </div>
      {description && (
        <Text slot="description" className={DESCRIPTION}>
          {description}
        </Text>
      )}
      <FieldError className={ERROR}>{errorMessage}</FieldError>
    </AriaRadioGroup>
  );
}
