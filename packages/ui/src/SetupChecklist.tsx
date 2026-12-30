import { useId } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { cx } from "./classes.ts";
import { LABEL } from "./field-parts.tsx";
import { Link } from "./Link.tsx";

export interface SetupChecklistItem {
  id: string;
  label: string;
  done: boolean;
  /** Where the missing thing is filled in, e.g. "#logistiikka". */
  href?: string;
}

export interface SetupChecklistProps {
  /** The small heading above, e.g. "Julkaisu". */
  label: string;
  /** The state in words, e.g. "3 kohtaa puuttuu". */
  heading: string;
  items: readonly SetupChecklistItem[];
  /** Read before an item, for screen readers: "Puuttuu" and "Valmis". */
  missingText: string;
  doneText: string;
}

/** What a draft still needs before it can be published (design-system.md §5). */
export function SetupChecklist({
  label,
  heading,
  items,
  missingText,
  doneText,
}: SetupChecklistProps) {
  const id = useId();
  const complete = items.every((item) => item.done);
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-sm border-2 border-navy-600 p-5 shadow-card"
    >
      <p className={cx(LABEL, "text-muted")}>{label}</p>
      <h2
        id={id}
        className={cx(
          "font-display text-card-title font-extrabold italic",
          complete ? "text-success-fg" : "text-warning-fg",
        )}
      >
        {heading}
      </h2>
      <ul className="divide-y divide-line">
        {items.map((item) => {
          const Icon = item.done ? CircleCheck : CircleAlert;
          return (
            <li key={item.id} className="flex items-center gap-3 py-2">
              <Icon
                aria-hidden="true"
                className={cx("size-5 shrink-0", item.done ? "text-success-fg" : "text-warning-fg")}
              />
              <span className="min-w-0 hyphens-auto wrap-anywhere">
                <span className="sr-only">{item.done ? doneText : missingText}: </span>
                {!item.done && item.href ? <Link href={item.href}>{item.label}</Link> : item.label}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
