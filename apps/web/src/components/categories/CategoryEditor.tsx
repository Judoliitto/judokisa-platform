// The form for one category, new or existing (F8-category-edit-has-entries). An edit takes
// the category's own version; a new category takes the competition's (BR-CMP-016).
import { useEffect, useRef, useState } from "react";
import { BilingualField, Button, Notice, RadioGroup, TextField } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { displayWeightClass } from "@judokisa/format";
import { browserApi } from "../../lib/api";
import { useManagedCompetition, useVersionedSave } from "../../lib/managed-competition";
import { changedFields, issueErrors, reader } from "../../lib/settings-form";
import {
  addWeight,
  weightsError,
  withLockedClasses,
  type AddError,
  type WeightsError,
} from "../../lib/weight-classes";
import { ConflictNotice } from "../ConflictNotice";
import { DeleteCategory } from "./DeleteCategory";
import { WeightClassEditor } from "./WeightClassEditor";

export type Category = ReturnType<
  typeof useManagedCompetition
>["competition"]["categories"][number];

type Gender = Category["gender"];
type EntryType = Category["entryType"];
type FieldCode =
  "required" | "number" | "invalid_value" | "code_format" | "duplicate_code" | "age_order";
type Errors = Partial<Record<string, FieldCode>>;

export interface CategoryEditorProps {
  /** Absent for a new category. */
  category?: Category | undefined;
  onSaved: () => void;
  onDeleted: () => void;
  onCancel: () => void;
  /** The saved values were read again after a conflict: start the form over. */
  onReloaded: () => void;
}

export function CategoryEditor(props: CategoryEditorProps) {
  const { category, onSaved, onDeleted, onCancel, onReloaded } = props;
  const t = useTranslations("manage.categories");
  const { competition, reload } = useManagedCompetition();
  const { save, pending, conflict, reloadAfterConflict } = useVersionedSave();
  const [entryType, setEntryType] = useState<EntryType>(category?.entryType ?? "individual");
  const [kept, setWeights] = useState<string[]>(category?.weightClasses ?? []);
  const [weightText, setWeightText] = useState("");
  const [weightError, setWeightError] = useState<AddError | WeightsError | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<"denied" | "failed" | "entries" | null>(null);
  // The classes a save asked to remove when the API said they have entries.
  const [refused, setRefused] = useState<string[]>([]);
  const form = useRef<HTMLFormElement>(null);
  const sent = useRef({ body: "", key: "" });
  // A draft competition can have no entries: no numbers of them are shown (BR-REG-121).
  const isDraft = competition.status === "draft";
  const locked = category?.hasEntries ?? false;
  const lockedClasses = (category?.weightClassEntries ?? [])
    .filter((each) => each.hasEntries)
    .map((each) => each.weightClass);
  const weights = withLockedClasses(kept, lockedClasses);
  const taken = refused.filter((label) => lockedClasses.includes(label));

  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>("input[name=code], input[type=radio]")?.focus();
  }, []);

  useEffect(() => {
    const invalid = form.current?.querySelector<HTMLElement>("[aria-invalid=true]");
    const target = invalid?.matches("input") ? invalid : invalid?.querySelector("input");
    target?.focus();
  }, [errors, weightError]);

  async function submit(data: FormData) {
    if (pending) return;
    const typed = reader(data);
    const fields = {
      code: typed.required("code"),
      name: typed.bilingual("name") ?? { fi: "", en: null },
      minAge: typed.number("minAge", 0, 120),
      maxAge: typed.number("maxAge", 0, 120),
      gender: typed.raw("gender") as Gender,
      maxEntries: typed.number("maxEntries"),
    };
    const found: Errors = { ...(typed.errors as Errors) };
    if (!fields.name.fi) found["name"] = "required";
    if (fields.code && !/^[A-Za-z0-9-]{1,20}$/.test(fields.code)) found["code"] = "code_format";
    if (fields.minAge !== null && fields.maxAge !== null && fields.minAge > fields.maxAge) {
      found["maxAge"] ??= "age_order";
    }

    // A class typed but not added is meant to be saved too.
    let weightClasses = entryType === "individual" ? weights : [];
    let broken: AddError | WeightsError | null = null;
    if (entryType === "individual" && weightText.trim()) {
      const result = addWeight(weights, weightText);
      if ("error" in result) broken = result.error;
      else {
        weightClasses = result.labels;
        setWeights(result.labels);
        setWeightText("");
      }
    }
    if (entryType === "individual") broken ??= weightsError(weightClasses);

    setFailure(null);
    setRefused([]);
    setErrors(found);
    setWeightError(broken);
    if (Object.keys(found).length || broken) return;

    const values = { ...fields, weightClasses };
    let result;
    if (category) {
      const body = changedFields(category, values);
      if (Object.keys(body).length === 0) {
        onSaved();
        return;
      }
      result = await save((headers) =>
        browserApi.PATCH("/categories/{categoryId}", {
          headers,
          params: {
            path: { categoryId: category.id },
            header: { "If-Match": category.version },
          },
          body,
        }),
      );
    } else {
      const body = { entryType, ...values };
      const json = JSON.stringify(body);
      if (sent.current.body !== json) sent.current = { body: json, key: crypto.randomUUID() };
      result = await save((headers, ifMatch) =>
        browserApi.POST("/competitions/{competitionKey}/categories", {
          headers,
          params: {
            path: { competitionKey: competition.id },
            header: { "If-Match": ifMatch, "Idempotency-Key": sent.current.key },
          },
          body,
        }),
      );
    }
    if (result.outcome === "saved") onSaved();
    else if (result.outcome === "invalid") {
      const issues = issueErrors(result.issues) as Partial<Record<string, string>>;
      if (issues["weightClasses"]) setWeightError("invalid");
      if (result.issues.some((issue) => issue.code === "duplicate_code")) {
        setErrors({ code: "duplicate_code" });
      } else {
        setErrors(Object.fromEntries(Object.keys(issues).map((field) => [field, "invalid_value"])));
      }
    } else if (result.outcome === "denied") setFailure("denied");
    else if (result.outcome === "failed") {
      if (category && result.code === "category_has_entries") {
        // Read the locks again. What was typed stays, and a class that got an entry returns.
        setRefused(category.weightClasses.filter((label) => !weightClasses.includes(label)));
        setWeights(weightClasses);
        await reload();
      }
      setFailure(
        result.code === "duplicate_code"
          ? null
          : result.code === "category_has_entries"
            ? "entries"
            : "failed",
      );
      if (result.code === "duplicate_code") setErrors({ code: "duplicate_code" });
    }
  }

  const error = (field: string) => {
    const code = errors[field];
    return code ? t(`errors.${code}`) : undefined;
  };
  const numberField = (
    name: "minAge" | "maxAge" | "maxEntries",
    label: string,
    value: number | null | undefined,
  ) => (
    <TextField
      name={name}
      label={label}
      defaultValue={value === null || value === undefined ? "" : String(value)}
      inputMode="numeric"
      errorMessage={error(name)}
      validationBehavior="aria"
      {...(name === "maxEntries"
        ? { placeholder: t("noLimit"), note: t("optional"), description: t("capacityHint") }
        : { textAfter: t("years"), note: t("optional") })}
    />
  );
  const title = category ? t("editTitle", { code: category.code }) : t("addTitle");

  return (
    <div className="flex min-w-0 flex-col gap-5 rounded-sm border-outline border-navy-600 bg-bg px-4 py-5 shadow-card lg:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="min-w-0 font-display text-card-title font-extrabold text-navy-600 italic">
          {title}
        </h3>
        {category && !isDraft && (
          <p className="text-meta text-muted">
            {t("registered", { count: category.registeredCount })}
          </p>
        )}
      </div>
      {locked && (
        <Notice tone="info" size="compact" title={t("keepTitle")}>
          {t("keepText")}
        </Notice>
      )}
      {conflict && (
        <ConflictNotice
          onReload={() => {
            void reloadAfterConflict().then(onReloaded);
          }}
        />
      )}
      <form
        ref={form}
        noValidate
        aria-label={title}
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(new FormData(event.currentTarget));
        }}
      >
        {!category && (
          <RadioGroup
            label={t("type.label")}
            variant="pills"
            value={entryType}
            onChange={(value) => {
              setEntryType(value as EntryType);
              setWeightError(null);
            }}
            options={(["individual", "kata", "team"] as const).map((value) => ({
              value,
              label: t(`type.${value}`),
            }))}
          />
        )}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
          <TextField
            name="code"
            label={t("code")}
            defaultValue={category?.code ?? ""}
            description={t("codeHint")}
            errorMessage={error("code")}
            isRequired
            validationBehavior="aria"
          />
          <div className="min-w-0 lg:col-span-2">
            <BilingualField
              label={t("names")}
              labelHidden
              isRequired
              optionalText={t("optional")}
              missingHint={t("missingName")}
              finnish={{
                name: "name-fi",
                label: t("nameFi"),
                defaultValue: category?.name.fi ?? "",
                errorMessage: error("name"),
              }}
              english={{
                name: "name-en",
                label: t("nameEn"),
                defaultValue: category?.name.en ?? "",
              }}
            />
          </div>
          {numberField("minAge", t("minAge"), category?.minAge)}
          {numberField("maxAge", t("maxAge"), category?.maxAge)}
          {numberField("maxEntries", t("capacity"), category?.maxEntries)}
        </div>
        <RadioGroup
          name="gender"
          label={t("genderLabel")}
          variant="pills"
          defaultValue={category?.gender ?? "women"}
          options={(["women", "men", "both"] as const).map((value) => ({
            value,
            label: t(`gender.${value}`),
          }))}
        />
        {entryType === "individual" && (
          <WeightClassEditor
            labels={weights}
            onChange={setWeights}
            entries={category?.weightClassEntries}
            showsCounts={category !== undefined && !isDraft}
            error={weightError}
            onError={setWeightError}
            text={weightText}
            onText={setWeightText}
          />
        )}
        {failure && (
          <p role="alert" className="text-error-fg">
            {failure === "entries" && taken.length
              ? t("failures.classEntries", {
                  classes: taken.map(displayWeightClass).join(", "),
                })
              : t(`failures.${failure}`)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">{t(category ? "save" : "create")}</Button>
          <Button variant="secondary" onPress={onCancel}>
            {t("cancel")}
          </Button>
        </div>
      </form>
      {category && (
        <DeleteCategory category={category} onDeleted={onDeleted} onReloaded={onReloaded}>
          {(open) => (
            <div className="flex flex-col items-start gap-1">
              <Button
                variant="danger-outline"
                onPress={open}
                {...(locked && {
                  disabledReason: t("hasEntries", { count: category.registeredCount }),
                })}
              >
                {t("remove")}
              </Button>
            </div>
          )}
        </DeleteCategory>
      )}
    </div>
  );
}
