// The weight classes of one individual category (F8-category-edit-has-entries, BR-CMP-016).
// Classes can't be removed once the category has entries (BR-CMP-017).
import { useRef, useState } from "react";
import { displayWeightClass } from "@judokisa/format";
import { Button, IconButton, Lock, Plus, TextField, X } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { addWeight, type AddError, type WeightsError } from "../../lib/weight-classes";

export interface WeightClassEditorProps {
  labels: readonly string[];
  onChange: (labels: string[]) => void;
  /** The category has entries: the saved classes stay. */
  locked: boolean;
  saved: readonly string[];
  error: AddError | WeightsError | null;
  onError: (error: AddError | null) => void;
  /** What is typed but not yet added. */
  text: string;
  onText: (text: string) => void;
}

export function WeightClassEditor(props: WeightClassEditorProps) {
  const { labels, onChange, locked, saved, error, onError, text, onText } = props;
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
  const anyLocked = locked && saved.length > 0;

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 font-semibold">{t("weights.title")}</legend>
      <ul aria-label={t("weights.list")} className="flex flex-wrap gap-2">
        {labels.map((label) => (
          <li
            key={label}
            className="flex min-h-11 items-center gap-1 rounded-sm border border-border-strong pl-3"
          >
            <span className="font-semibold">{displayWeightClass(label)}</span>
            {locked && saved.includes(label) ? (
              <span className="flex size-11 items-center justify-center text-muted">
                <Lock aria-hidden="true" className="size-4" />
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
        ))}
      </ul>
      {anyLocked && <p className="text-meta text-muted">{t("weights.locked")}</p>}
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
