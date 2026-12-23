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
  NO_CLUB,
  draftProblems,
  emailProblem,
  isNumber,
  openCategories,
  weightFor,
  type Draft,
  type ExtraField,
  type RegistrationOptions,
  type RegistrationPerson,
} from "../../lib/registration";
import { BirthDatePrompt } from "./BirthDatePrompt";
import { useEntryTexts } from "./entry-texts";

export function PersonForm({
  person,
  draft,
  options,
  today,
  showMissing,
  only,
  onChange,
  reload,
}: {
  person: RegistrationPerson;
  draft: Draft;
  options: RegistrationOptions;
  today: string;
  /** The user tried to go on: every field that is missing says so. */
  showMissing: boolean;
  /** An existing entry of which only this part may be changed (BR-REG-017). */
  only?: "choices" | "contact" | undefined;
  onChange: (change: Partial<Draft>) => void;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("registration");
  const { categoryName, weightName, entryName, warningText } = useEntryTexts(options);
  const [emailLeft, setEmailLeft] = useState(false);
  const name = `${person.firstName} ${person.lastName}`;

  const entered = person.existingEntries.map((entry) => {
    const text = entryName(entry.categoryId, entry.weightClass);
    return entry.status === "waitlisted" ? t("waitlisted", { entry: text }) : text;
  });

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
  const emailError = emailLeft || showMissing ? emailProblem(draft.email) : null;
  const missing = new Set(
    showMissing ? draftProblems(person, draft, options.categories, options.extraFields) : [],
  );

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
        <div role="group" aria-label={name}>
          <BirthDatePrompt
            person={person}
            today={today}
            showMissing={showMissing}
            reload={reload}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-4">
          {/* Named, so that a screen reader says whose field has the focus. The contact fields
              are outside: their fieldset carries the name itself. */}
          <div role="group" aria-label={name} className="flex flex-col gap-4 empty:hidden">
            {entered.length > 0 && (
              <p className="text-meta text-muted">
                {t("existing", { entries: entered.join(", ") })}
              </p>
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
                  ...(draft.clubId === "" ? [{ value: "", label: t("chooseClub") }] : []),
                  ...person.clubs.map((club) => ({ value: club.id, label: club.name })),
                  // A Club Representative enters for their own club (BR-REG-005).
                  ...(person.relationship === "club_representative"
                    ? []
                    : [{ value: NO_CLUB, label: t("noClub") }]),
                ]}
                {...(missing.has("club") ? { errorMessage: t("clubRequired") } : {})}
              />
            )}
            {only !== "contact" && (
              <>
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
                  errorMessage={missing.has("category") ? t("categoryRequired") : undefined}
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
                      ...(draft.weightClass === ""
                        ? [{ value: "", label: t("chooseWeightClass") }]
                        : []),
                      ...weightClasses.map((label) => ({ value: label, label: weightName(label) })),
                    ]}
                    {...(missing.has("weightClass") ? { errorMessage: t("weightRequired") } : {})}
                  />
                )}
                {options.extraFields.map((field) => (
                  <ExtraInput
                    key={field.key}
                    id={`${person.personId}-${field.key}`}
                    field={field}
                    value={draft.extras[field.key]}
                    isMissing={missing.has(`extra:${field.key}`)}
                    onChange={(value) => {
                      onChange({ extras: { ...draft.extras, [field.key]: value } });
                    }}
                  />
                ))}
              </>
            )}
          </div>
          {only !== "choices" && (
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
                {...(person.contact.email === null
                  ? { description: t("emailHint", { name }) }
                  : {})}
                {...(emailError
                  ? {
                      errorMessage: t(emailError === "required" ? "emailRequired" : "emailInvalid"),
                    }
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
          )}
        </div>
      )}
    </Card>
  );
}

export function ExtraInput({
  id,
  field,
  value,
  isMissing,
  onChange,
}: {
  id: string;
  field: ExtraField;
  value: string | boolean | undefined;
  isMissing: boolean;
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
        {...(isMissing ? { errorMessage: t("fieldRequired") } : {})}
      />
    );
  }
  const error =
    field.type === "number" && text !== "" && !isNumber(text)
      ? t("number")
      : isMissing
        ? t("fieldRequired")
        : undefined;
  return (
    <TextField
      label={label}
      {...note}
      name={id}
      isRequired={field.required}
      validationBehavior="aria"
      value={text}
      onChange={onChange}
      errorMessage={error}
    />
  );
}
