// The weight classes of one individual category (F8-category-edit-has-entries, BR-CMP-016).
// A class with entries is locked; the others can be removed (BR-CMP-017, BR-REG-123).
import { useRef, useState } from "react";
import { displayWeightClass } from "@judokisa/format";
import { Button, IconButton, Lock, Plus, TextField, X } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { addWeight, type AddError, type WeightsError } from "../../lib/weight-classes";
import type { Category } from "./CategoryEditor";

export interface WeightClassEditorProps {
  labels: readonly string[];
  onChange: (labels: string[]) => void;
  /** The entries of the saved classes; absent for a new category. */
  entries?: Category["weightClassEntries"] | undefined;
  /** How many are registered in each class is shown. */
  showsCounts: boolean;
  error: AddError | WeightsError | null;
  onError: (error: AddError | null) => void;
  /** What is typed but not yet added. */
  text: string;
  onText: (text: string) => void;
}

export function WeightClassEditor(props: WeightClassEditorProps) {
  const { labels, onChange, entries, showsCounts, error, onError, text, onText } = props;
  const t = useTranslations("manage.categories");
  const [announcement, setAnnouncement] = useState("");
  const field = useRef<HTMLDivElement>(null);
  const focusField = () => field.current?.querySelector("input")?.focus();

  function add() {
    if (!text.trim()) return focusField();
    const result = addWeight(labels, text);
    if ("error" in result) {
      onError(result.error);
    } else {
      const added = result.labels.find((label) => !labels.includes(label)) ?? "";
      onChange(result.labels);
      onText("");
      onError(null);
      setAnnouncement(t("weights.added", { label: displayWeightClass(added) }));
    }
    focusField();
  }

  const message =
    error === null
      ? undefined
      : error === "required"
        ? t("errors.weights_required")
        : error === "invalid"
          ? t("errors.weights_invalid")
          : t(`errors.${error}`);
  const saved = new Map(entries?.map((each) => [each.weightClass, each]));
  const ended = entries?.filter((each) => each.onlyWithdrawnOrRemoved) ?? [];

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 font-semibold">{t("weights.title")}</legend>
      <ul aria-label={t("weights.list")} className="flex flex-wrap gap-2">
        {labels.map((label) => {
          const found = saved.get(label);
          const locked = found?.hasEntries ?? false;
          return (
            <li
              key={label}
              className="flex min-h-11 items-center gap-2 rounded-sm border border-border-strong pl-3"
            >
              <span className="font-semibold">
                {displayWeightClass(label)}
                {label !== "open" && ` ${t("classes.unit")}`}
              </span>
              {showsCounts && (
                <span className="text-meta text-muted">
                  <span aria-hidden="true">{found?.registeredCount ?? 0}</span>
                  <span className="sr-only">
                    {t("weights.count", { count: found?.registeredCount ?? 0 })}
                  </span>
                </span>
              )}
              {locked ? (
                <span className="flex size-11 items-center justify-center text-muted">
                  <Lock aria-hidden="true" className="size-4" />
                  <span className="sr-only">{t("weights.lockedMark")}</span>
                </span>
              ) : (
                <IconButton
                  label={t("weights.remove", { label: displayWeightClass(label) })}
                  icon={X}
                  onPress={() => {
                    onChange(labels.filter((other) => other !== label));
                    onError(null);
                    setAnnouncement(t("weights.removed", { label: displayWeightClass(label) }));
                    focusField();
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      {entries?.some((each) => each.hasEntries) && (
        <p className="text-meta text-muted">{t("weights.locked")}</p>
      )}
      {ended.length > 0 && (
        <p className="text-meta text-muted">
          {t("weights.onlyEnded", {
            classes: ended.map((each) => displayWeightClass(each.weightClass)).join(", "),
          })}
        </p>
      )}
      <div ref={field} className="flex flex-wrap items-start gap-3">
        <div
          className="min-w-0"
          onKeyDown={(event) => {
            // Enter adds the class; it must not save the category.
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
        >
          <TextField
            label={t("weights.new")}
            placeholder={t("weights.placeholder")}
            value={text}
            onChange={onText}
            errorMessage={message}
            validationBehavior="aria"
          />
        </div>
        <div className="flex flex-col pt-6">
          <Button variant="secondary" onPress={add}>
            <Plus aria-hidden="true" className="size-5" />
            {t("weights.add")}
          </Button>
        </div>
      </div>
      <p className="text-meta text-muted">{t("weights.help")}</p>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </fieldset>
  );
}
