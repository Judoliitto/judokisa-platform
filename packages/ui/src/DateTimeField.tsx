import { useId } from "react";
import { DateField, type CalendarLabels } from "./DateField.tsx";
import { DESCRIPTION, ERROR, LabelText, type FieldLabelProps } from "./field-parts.tsx";
import { TextField } from "./TextField.tsx";

export interface DateTimeFieldProps extends FieldLabelProps {
  /** The visible label of the pair, e.g. "Ilmoittautuminen päättyy". */
  label: string;
  /** The inputs' accessible names, e.g. "Päivä" and "Kellonaika". Not shown. */
  dateLabel: string;
  timeLabel: string;
  /** The form field names. The values are the text as typed, d.m.yyyy and h.mm. */
  dateName: string;
  timeName: string;
  /** The word before the time, "klo" in Finnish. */
  timeText: string;
  datePlaceholder?: string;
  timePlaceholder?: string;
  calendarLabels: CalendarLabels;
  locale: "fi" | "en";
  /** The first and last date the calendar offers, "yyyy-mm-dd", as in DateField. */
  minValue: string;
  maxValue: string;
  defaultDate?: string;
  defaultTime?: string;
  isRequired?: boolean;
  description?: string | undefined;
  /** Why the date or time is not accepted. Shown once below and marks both invalid. */
  errorMessage?: string | undefined;
}

/**
 * A date and a time of day in Finnish time (design-system.md §5): a DateField and a time box.
 * It checks nothing: the screen reads the pair with `instantFromFinnish` and the server
 * validates it.
 */
export function DateTimeField({
  label,
  note,
  flag,
  dateLabel,
  timeLabel,
  dateName,
  timeName,
  timeText,
  datePlaceholder,
  timePlaceholder,
  calendarLabels,
  locale,
  minValue,
  maxValue,
  defaultDate = "",
  defaultTime = "",
  isRequired = false,
  description,
  errorMessage,
}: DateTimeFieldProps) {
  const id = useId();
  const invalid = errorMessage !== undefined;
  const describedBy = [description && `${id}-description`, invalid && `${id}-error`]
    .filter(Boolean)
    .join(" ");
  const shared = {
    labelHidden: true,
    isRequired,
    isInvalid: invalid,
    ...(describedBy && { "aria-describedby": describedBy }),
  };

  return (
    <fieldset className="flex min-w-0 flex-col gap-1">
      <legend className="mb-1">
        <LabelText label={label} note={note} flag={flag} />
      </legend>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <DateField
            {...shared}
            label={dateLabel}
            name={dateName}
            {...(datePlaceholder && { placeholder: datePlaceholder })}
            calendarLabels={calendarLabels}
            locale={locale}
            minValue={minValue}
            maxValue={maxValue}
            defaultValue={defaultDate}
          />
        </div>
        <div className="w-time shrink-0">
          <TextField
            {...shared}
            label={timeLabel}
            name={timeName}
            textBefore={timeText}
            placeholder={timePlaceholder}
            inputMode="decimal"
            defaultValue={defaultTime}
          />
        </div>
      </div>
      {description && (
        <span id={`${id}-description`} className={DESCRIPTION}>
          {description}
        </span>
      )}
      {invalid && (
        <span id={`${id}-error`} className={ERROR}>
          {errorMessage}
        </span>
      )}
    </fieldset>
  );
}
