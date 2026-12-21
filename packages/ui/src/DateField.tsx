import { useState } from "react";
import { CalendarDate, parseDate } from "@internationalized/date";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarMonthPicker,
  CalendarYearPicker,
  Dialog,
  DialogTrigger,
  FieldError,
  I18nProvider,
  Input,
  Label,
  Popover,
  Text,
  TextField as AriaTextField,
} from "react-aria-components";
import { cx } from "./classes.ts";
import {
  BOX,
  BOX_INPUT,
  DESCRIPTION,
  ERROR,
  LabelText,
  type FieldLabelProps,
} from "./field-parts.tsx";
import { isoFromFinnishDate } from "./finnish-date.ts";
import { IconButton } from "./IconButton.tsx";
import { Select } from "./Select.tsx";

/** The calendar's accessible names, from the message catalogue. */
export interface CalendarLabels {
  /** The button that opens the calendar. */
  open: string;
  month: string;
  year: string;
  previousMonth: string;
  nextMonth: string;
}

export interface DateFieldProps extends FieldLabelProps {
  /** Keeps the label for screen readers only, when a group around the field names it. */
  labelHidden?: boolean;
  placeholder?: string;
  /** Marks the field invalid when the message is shown elsewhere (DateTimeField). */
  isInvalid?: boolean;
  "aria-describedby"?: string;
  /** The visible label, from the message catalogue. It also says the format, d.m.yyyy. */
  label: string;
  /** The form field name. The form value is the text as typed, d.m.yyyy. */
  name: string;
  calendarLabels: CalendarLabels;
  /** The page's language, for month and weekday names. */
  locale: "fi" | "en";
  /** The first date the calendar offers, "yyyy-mm-dd". */
  minValue: string;
  /**
   * The last date the calendar offers, "yyyy-mm-dd". For a date of birth, today in Finland from
   * the app's injectable clock, passed down by the loader: never the browser's own date, which
   * tests and the settable clock cannot move (developer-experience.md §5.5).
   */
  maxValue: string;
  defaultValue?: string;
  autoComplete?: string;
  isRequired?: boolean;
  /** A hint below the field. Read with the field. */
  description?: string;
  /** Why the value is not accepted. Shown below the field and marks it invalid. */
  errorMessage?: string;
}

/**
 * A date field (design-system.md §5): the date is typed as d.m.yyyy, or picked in a calendar
 * that a button opens. Typing stays the fast way to a date of birth decades back; the
 * calendar has month and year selects for the same reason. It checks nothing: the screen
 * reads the value with `isoFromFinnishDate` and the server validates it.
 */
export function DateField({
  label,
  labelHidden,
  note,
  flag,
  placeholder,
  isInvalid = false,
  "aria-describedby": describedBy,
  name,
  calendarLabels,
  locale,
  minValue,
  maxValue,
  defaultValue = "",
  autoComplete,
  isRequired = false,
  description,
  errorMessage,
}: DateFieldProps) {
  const [text, setText] = useState(defaultValue);
  const [isOpen, setOpen] = useState(false);

  return (
    <AriaTextField
      name={name}
      value={text}
      onChange={setText}
      isRequired={isRequired}
      isInvalid={isInvalid || errorMessage !== undefined}
      {...(describedBy && { "aria-describedby": describedBy })}
      className="flex min-w-0 flex-col gap-1"
    >
      <Label className={cx(labelHidden && "sr-only")}>
        <LabelText label={label} note={note} flag={flag} />
      </Label>
      <span className="flex gap-2">
        <span
          className={cx(BOX, "has-data-hovered:border-navy-600 has-data-invalid:border-error-fg")}
        >
          <Input
            {...(autoComplete && { autoComplete })}
            {...(placeholder && { placeholder })}
            // "decimal" offers digits and a separator on a phone; "numeric" has no full stop.
            inputMode="decimal"
            className={BOX_INPUT}
          />
        </span>
        <DialogTrigger isOpen={isOpen} onOpenChange={setOpen}>
          <IconButton label={calendarLabels.open} icon={CalendarDays} />
          <Popover
            placement="bottom end"
            className="w-calendar overflow-auto rounded-lg border border-border-strong bg-bg p-2 shadow-menu"
          >
            <Dialog aria-label={label}>
              <I18nProvider locale={locale === "fi" ? "fi-FI" : "en-GB"}>
                <DateCalendar
                  text={text}
                  minValue={parseDate(minValue)}
                  maxValue={parseDate(maxValue)}
                  labels={calendarLabels}
                  onPick={(date) => {
                    setText(`${String(date.day)}.${String(date.month)}.${String(date.year)}`);
                    setOpen(false);
                  }}
                />
              </I18nProvider>
            </Dialog>
          </Popover>
        </DialogTrigger>
      </span>
      {description && (
        <Text slot="description" className={DESCRIPTION}>
          {description}
        </Text>
      )}
      <FieldError className={ERROR}>{errorMessage}</FieldError>
    </AriaTextField>
  );
}

interface DateCalendarProps {
  /** The field's text: its date, if it is one the calendar offers, is shown selected. */
  text: string;
  minValue: CalendarDate;
  maxValue: CalendarDate;
  labels: CalendarLabels;
  onPick: (date: CalendarDate) => void;
}

function DateCalendar({ text, minValue, maxValue, labels, onPick }: DateCalendarProps) {
  const iso = isoFromFinnishDate(text);
  const typed = iso ? parseDate(iso) : null;
  const selected = typed && typed.compare(minValue) >= 0 && typed.compare(maxValue) <= 0;

  return (
    <Calendar
      autoFocus
      firstDayOfWeek="mon"
      minValue={minValue}
      maxValue={maxValue}
      value={selected ? typed : null}
      defaultFocusedValue={selected ? typed : maxValue}
      onChange={onPick}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap gap-2 px-1">
        <CalendarMonthPicker format="long">
          {({ value, onChange, items }) => (
            <div className="flex-auto">
              <Select
                label={labels.month}
                name="calendar-month"
                value={String(value)}
                onChange={(month) => {
                  onChange(Number(month));
                }}
                options={items.map((item) => ({
                  value: String(item.id),
                  label: item.formatted,
                }))}
              />
            </div>
          )}
        </CalendarMonthPicker>
        {/* More years than there can be between the limits, so that all are listed. */}
        <CalendarYearPicker visibleYears={maxValue.year - minValue.year + 1}>
          {({ value, onChange, items }) => (
            <div className="flex-auto">
              <Select
                label={labels.year}
                name="calendar-year"
                value={String(value)}
                onChange={(year) => {
                  onChange(Number(year));
                }}
                options={items.map((item) => ({
                  value: String(item.id),
                  label: item.formatted,
                }))}
              />
            </div>
          )}
        </CalendarYearPicker>
      </div>
      <div className="flex justify-between">
        <IconButton slot="previous" label={labels.previousMonth} icon={ChevronLeft} />
        <IconButton slot="next" label={labels.nextMonth} icon={ChevronRight} />
      </div>
      <CalendarGrid weekdayStyle="short" className="w-full table-fixed border-collapse">
        {(date) => (
          <CalendarCell
            date={date}
            className="flex h-11 w-full cursor-pointer items-center justify-center rounded-sm text-body text-ink data-disabled:cursor-default data-disabled:text-disabled data-hovered:bg-surface data-outside-month:invisible data-selected:bg-navy-600 data-selected:font-bold data-selected:text-on-navy data-today:underline"
          />
        )}
      </CalendarGrid>
    </Calendar>
  );
}
