// A person's own fields: the inputs of the profile and of the person's page in the
// administration, or their values alone. Which can be changed is the API's answer (fieldRights).
import type { ReactNode } from "react";
import { DateField, RadioGroup, ReadOnlyField, Select, TextField } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { defaultCategories } from "../../lib/default-categories";
import {
  draftOf,
  mayEdit,
  refusalReason,
  weightChoices,
  type FieldErrors,
  type Person,
  type PersonField,
  type ProfileDraft,
  type TextField as TextFieldName,
} from "../../lib/profile";
import { usePersonTexts } from "./person-texts";
import { ProfileSection } from "./ProfileSection";

const GENDERS = ["man", "woman", "unspecified"] as const;
const GRADES = [
  ...["6", "5", "4", "3", "2", "1"].map((number) => `kyu${number}`),
  ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"].map((number) => `dan${number}`),
];

/** The fields with a label and a text of their own; the picture is chosen in PublicProfile. */
type LabelledField = Exclude<TextFieldName, "avatar">;

export interface PersonFieldsProps {
  person: Person;
  draft: ProfileDraft;
  errors?: FieldErrors;
  /** An error of the date of birth that isn't among `errors`. */
  dateError?: string | undefined;
  /** A hint under the date of birth. */
  dateHint?: string | undefined;
  /** The date field keeps its own text; a new number gives it the person's value again. */
  dateKey?: number;
  isOwn: boolean;
  today: string;
  /** Only the values. The sign-in address still says what it is. */
  isReadOnly?: boolean;
  /** For a page where the fields are a part of a section. */
  layout?: { headingLevel: 2 | 3; isWide: boolean };
  /** Another label for the email, e.g. when it is the sign-in address. */
  emailLabel?: string | undefined;
  onChange?: (changes: Partial<ProfileDraft>) => void;
  onDateTyped?: () => void;
}

export function PersonFields({
  person,
  draft,
  errors = {},
  dateError,
  dateHint,
  dateKey = 0,
  isOwn,
  today,
  isReadOnly = false,
  layout,
  emailLabel,
  onChange,
  onDateTyped,
}: PersonFieldsProps) {
  const t = useTranslations("profile");
  const locale = useLocale();
  const dateField = useTranslations("dateField");
  const { genderName: genders, gradeName, categoryName, weightName } = usePersonTexts();

  function change(field: LabelledField, value: string) {
    onChange?.({ [field]: value });
  }

  const label = (name: LabelledField) =>
    name === "email" && emailLabel ? emailLabel : t(`fields.${name}`);

  const fieldError = (field: PersonField) => {
    const code = errors[field];
    return code ? { errorMessage: t(`errors.${code}`) } : {};
  };

  /** The field as an input, or its value with the reason it can't be changed. */
  function field(
    name: LabelledField,
    input: () => ReactNode,
    shown: string = draftOf(person)[name],
  ) {
    if (!isReadOnly && mayEdit(person, name)) return input();
    const reason = refusalReason(person, name);
    return (
      <ReadOnlyField
        label={label(name)}
        value={shown}
        emptyText={t("notSet")}
        {...((!isReadOnly || reason === "account_email") && { reason: t(`reasons.${reason}`) })}
      />
    );
  }

  const text = (
    name: LabelledField,
    props: { type?: "email" | "tel"; autoComplete?: string; description?: string } = {},
  ) =>
    field(name, () => (
      <TextField
        label={label(name)}
        name={name}
        value={draft[name]}
        onChange={(value) => {
          change(name, value);
        }}
        {...fieldError(name)}
        {...(props.type && { type: props.type })}
        {...(props.autoComplete && isOwn
          ? { autoComplete: props.autoComplete }
          : { autoComplete: "off" })}
        {...(props.description && { description: props.description })}
      />
    ));

  // Contact details and the registration defaults are left out for a caller who may not see them.
  const seesContact = person.phone !== undefined;
  const clubs = person.clubs
    .map((club) =>
      club.status === "requested" ? t("clubRequested", { name: club.name }) : club.name,
    )
    .join(", ");

  return (
    <>
      <ProfileSection {...layout} title={t("sections.person")}>
        {text("firstName", { autoComplete: "given-name" })}
        {text("lastName", { autoComplete: "family-name" })}
        {field("dateOfBirth", () => (
          <div onChange={onDateTyped}>
            <DateField
              key={dateKey}
              label={t("fields.dateOfBirth")}
              name="dateOfBirth"
              defaultValue={draftOf(person).dateOfBirth}
              autoComplete={isOwn ? "bday" : "off"}
              locale={locale === "en" ? "en" : "fi"}
              minValue="1900-01-01"
              maxValue={today}
              calendarLabels={{
                open: dateField("open"),
                month: dateField("month"),
                year: dateField("year"),
                previousMonth: dateField("previousMonth"),
                nextMonth: dateField("nextMonth"),
              }}
              {...(dateError ? { errorMessage: dateError } : fieldError("dateOfBirth"))}
              {...(dateHint && { description: dateHint })}
            />
          </div>
        ))}
        {field(
          "gender",
          () => (
            <RadioGroup
              label={t("fields.gender")}
              name="gender"
              variant="pills"
              value={draft.gender}
              onChange={(value) => {
                change("gender", value);
              }}
              options={GENDERS.map((value) => ({ value, label: genders(value) }))}
              {...fieldError("gender")}
            />
          ),
          genders(person.gender),
        )}
        {text("nationality", { description: t("nationalityHint") })}
      </ProfileSection>

      {seesContact && (
        <ProfileSection {...layout} title={t("sections.contact")}>
          {text("phone", { type: "tel", autoComplete: "tel" })}
          {text("email", { type: "email", autoComplete: "email" })}
        </ProfileSection>
      )}

      <ProfileSection {...layout} title={t("sections.judo")}>
        <ReadOnlyField
          label={t("fields.club")}
          value={clubs}
          emptyText={t("noClub")}
          {...(!isReadOnly && { reason: t("clubReason") })}
        />
        {field(
          "judoGrade",
          () => (
            <Select
              label={t("fields.judoGrade")}
              name="judoGrade"
              value={draft.judoGrade}
              onChange={(value) => {
                change("judoGrade", value);
              }}
              options={[
                { value: "", label: t("noGrade") },
                ...GRADES.map((value) => ({ value, label: gradeName(value) })),
              ]}
              {...fieldError("judoGrade")}
            />
          ),
          gradeName(person.judoGrade ?? ""),
        )}
        {seesContact &&
          field(
            "defaultCategoryCode",
            () => (
              <Select
                label={t("fields.defaultCategoryCode")}
                name="defaultCategoryCode"
                value={draft.defaultCategoryCode}
                onChange={(value) => {
                  change("defaultCategoryCode", value);
                  // A weight class of the old category does not fit the new one.
                  if (value && !weightChoices(value, "").includes(draft.defaultWeightClass)) {
                    change("defaultWeightClass", "");
                  }
                }}
                options={[
                  { value: "", label: t("noCategory") },
                  ...[
                    ...new Set([
                      ...defaultCategories.map(({ code }) => code),
                      ...(person.defaultCategoryCode ? [person.defaultCategoryCode] : []),
                    ]),
                  ].map((value) => ({ value, label: categoryName(value) })),
                ]}
                {...fieldError("defaultCategoryCode")}
              />
            ),
            categoryName(person.defaultCategoryCode ?? ""),
          )}
        {seesContact &&
          field(
            "defaultWeightClass",
            () => (
              <Select
                label={t("fields.defaultWeightClass")}
                name="defaultWeightClass"
                value={draft.defaultWeightClass}
                onChange={(value) => {
                  change("defaultWeightClass", value);
                }}
                options={[
                  { value: "", label: t("noWeight") },
                  ...weightChoices(draft.defaultCategoryCode, draft.defaultWeightClass).map(
                    (value) => ({ value, label: weightName(value) }),
                  ),
                ]}
                {...fieldError("defaultWeightClass")}
              />
            ),
            weightName(person.defaultWeightClass ?? ""),
          )}
      </ProfileSection>
    </>
  );
}
