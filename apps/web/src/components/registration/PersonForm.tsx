// One person's part of the registration form (features/registration.md §5 "Per person"): club,
// category, weight class, extra fields and contact details.
import { useState } from "react";
import {
  Avatar,
  Card,
  CategoryChooser,
  Checkbox,
  Select,
  TextField,
  type CategoryOption,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { inLocale } from "../../lib/competition";
import {
  emailProblem,
  openCategories,
  weightFor,
  type Draft,
  type ExtraField,
  type RegistrationOptions,
  type RegistrationPerson,
} from "../../lib/registration";
import { BirthDatePrompt } from "./BirthDatePrompt";

type Warning = RegistrationPerson["categories"][number]["warnings"][number];

export function PersonForm({
  person,
  draft,
  options,
  today,
  onChange,
  reload,
}: {
  person: RegistrationPerson;
  draft: Draft;
  options: RegistrationOptions;
  today: string;
  onChange: (change: Partial<Draft>) => void;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("registration");
  const locale = useLocale();
  const [emailLeft, setEmailLeft] = useState(false);
  const name = `${person.firstName} ${person.lastName}`;

  const categoryName = (categoryId: string) => {
    const category = options.categories.find(({ id }) => id === categoryId);
    if (!category) return null;
    return `${category.code} · ${inLocale(category.name, locale).text}`;
  };
  const weightName = (label: string) => (label === "open" ? t("openWeight") : `${label} kg`);

  const entered = person.existingEntries.map((entry) => {
    const text = [
      categoryName(entry.categoryId) ?? t("otherEntry"),
      entry.weightClass && weightName(entry.weightClass),
    ]
      .filter(Boolean)
      .join(" ");
    return entry.status === "waitlisted" ? t("waitlisted", { entry: text }) : text;
  });

  const warningText = ({ code, params }: Warning): string | null => {
    if (code === "date_of_birth_missing") return t("noBirthDate");
    if (code === "gender_ineligible") {
      return t(params?.["gender"] === "men" ? "genderMen" : "genderWomen");
    }
    if (code !== "age_ineligible") return null;
    const [min, max] = [params?.["minAge"], params?.["maxAge"]];
    const year = String(params?.["year"]);
    if (typeof min === "number" && typeof max === "number") {
      return t("ageBetween", { min, max, year });
    }
    if (typeof min === "number") return t("ageFrom", { min, year });
    return t("ageTo", { max: Number(max), year });
  };

  const categories: CategoryOption[] = openCategories(person).flatMap((choice) => {
    const label = categoryName(choice.categoryId);
    if (label === null) return [];
    const warnings = choice.warnings.map(warningText).filter((text) => text !== null);
    return [
      {
        id: choice.categoryId,
        label,
        eligible: choice.eligible,
        warnings: choice.eligible === false ? [...warnings, t("warnAnyway")] : warnings,
        // A full competition is said once, above the persons.
        waitlistNote:
          choice.wouldWaitlist && options.registrationState !== "full"
            ? t("willWait", { name })
            : undefined,
      },
    ];
  });
  const weightClasses =
    options.categories.find(({ id }) => id === draft.categoryId)?.weightClasses ?? [];
  const emailError = emailLeft ? emailProblem(draft.email) : null;

  return (
    <Card
      headingLevel={3}
      leading={<Avatar name={name} />}
      title={name}
      details={[
        person.birthYear === null
          ? t("birthUnknown")
          : t("born", { year: String(person.birthYear) }),
        person.clubs.length === 1 ? person.clubs[0]?.name : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      {person.personVersion !== null ? (
        <BirthDatePrompt person={person} today={today} reload={reload} />
      ) : (
        <div className="flex flex-col gap-4 p-4">
          {entered.length > 0 && (
            <p className="text-meta text-muted">{t("existing", { entries: entered.join(", ") })}</p>
          )}
          {person.clubs.length > 1 && (
            <Select
              label={t("club")}
              name={`club-${person.personId}`}
              value={draft.clubId}
              onChange={(clubId) => {
                onChange({ clubId });
              }}
              options={[
                { value: "", label: t("noClub") },
                ...person.clubs.map((club) => ({ value: club.id, label: club.name })),
              ]}
            />
          )}
          <CategoryChooser
            labels={{
              label: t("category"),
              placeholder: t("chooseCategory"),
              eligibleGroup: t("eligibleGroup"),
              otherGroup: t("otherGroup"),
              proposed: t("proposed"),
              warningTitle: t("warningTitle"),
              waitlistTitle: t("categoryFull"),
            }}
            name={`category-${person.personId}`}
            categories={categories}
            value={draft.categoryId}
            proposedId={person.proposedCategoryId}
            onChange={(categoryId) => {
              onChange({
                categoryId,
                weightClass: weightFor(person, options.categories, categoryId),
              });
            }}
          />
          {weightClasses.length > 0 && (
            <Select
              label={t("weightClass")}
              name={`weight-${person.personId}`}
              value={draft.weightClass}
              onChange={(weightClass) => {
                onChange({ weightClass });
              }}
              options={[
                ...(draft.weightClass === "" ? [{ value: "", label: t("chooseWeightClass") }] : []),
                ...weightClasses.map((label) => ({ value: label, label: weightName(label) })),
              ]}
            />
          )}
          {options.extraFields.map((field) => (
            <ExtraInput
              key={field.key}
              id={`${person.personId}-${field.key}`}
              field={field}
              value={draft.extras[field.key]}
              onChange={(value) => {
                onChange({ extras: { ...draft.extras, [field.key]: value } });
              }}
            />
          ))}
          <fieldset className="flex min-w-0 flex-col gap-4">
            {/* The name tells the persons' fields apart for a screen reader. */}
            <legend className="pb-2 font-bold text-ink">
              {t("contactHeading")}
              <span className="sr-only">: {name}</span>
            </legend>
            <TextField
              label={t("email")}
              name={`email-${person.personId}`}
              type="email"
              isRequired
              validationBehavior="aria"
              value={draft.email}
              onChange={(email) => {
                onChange({ email });
              }}
              onBlur={() => {
                setEmailLeft(true);
              }}
              {...(person.contact.email === null ? { description: t("emailHint", { name }) } : {})}
              {...(emailError
                ? { errorMessage: t(emailError === "required" ? "emailRequired" : "emailInvalid") }
                : {})}
            />
            <TextField
              label={t("phone")}
              note={t("optional")}
              name={`phone-${person.personId}`}
              type="tel"
              value={draft.phone}
              onChange={(phone) => {
                onChange({ phone });
              }}
            />
          </fieldset>
        </div>
      )}
    </Card>
  );
}

function ExtraInput({
  id,
  field,
  value,
  onChange,
}: {
  id: string;
  field: ExtraField;
  value: string | boolean | undefined;
  onChange: (value: string | boolean) => void;
}) {
  const t = useTranslations("registration");
  const locale = useLocale();
  const label = inLocale(field.label, locale).text;
  const note = field.required ? {} : { note: t("optional") };
  const text = typeof value === "string" ? value : "";

  if (field.type === "checkbox") {
    return <Checkbox label={label} name={id} isSelected={value === true} onChange={onChange} />;
  }
  if (field.type === "select") {
    return (
      <Select
        label={label}
        {...note}
        name={id}
        value={text}
        onChange={onChange}
        options={[
          { value: "", label: t("chooseOption") },
          // The API takes the option's Finnish label as the value.
          ...(field.options ?? []).map((option) => ({
            value: option.fi,
            label: inLocale(option, locale).text,
          })),
        ]}
      />
    );
  }
  const notANumber =
    field.type === "number" && text !== "" && !Number.isFinite(Number(text.replace(",", ".")));
  return (
    <TextField
      label={label}
      {...note}
      name={id}
      isRequired={field.required}
      validationBehavior="aria"
      value={text}
      onChange={onChange}
      {...(notANumber ? { errorMessage: t("number") } : {})}
    />
  );
}
