// The fields of a profile. Which of them can be changed, and why the others can't, is the API's
// answer (fieldRights); only what was changed is sent, so a new read of the person keeps what
// the user typed.
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActingFor,
  ActionBar,
  Avatar,
  Button,
  DateField,
  Notice,
  RadioGroup,
  ReadOnlyField,
  Select,
  TextField,
  isoFromFinnishDate,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { useNavigate } from "react-router";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { defaultCategories } from "../../lib/default-categories";
import {
  draftOf,
  fieldErrors,
  mayEdit,
  patchOf,
  refusalReason,
  weightChoices,
  type FieldErrors,
  type Person,
  type PersonField,
  type ProfileDraft,
  type TextField as TextFieldName,
} from "../../lib/profile";
import { SessionContext, readAccount } from "../../lib/session";
import { useTaskActionBar } from "../../lib/task-bar";
import { ProfileSection } from "./ProfileSection";
import { PublicProfile } from "./PublicProfile";

const GENDERS = ["man", "woman", "unspecified"] as const;
const GRADES = [
  ...["6", "5", "4", "3", "2", "1"].map((number) => `kyu${number}`),
  ...["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"].map((number) => `dan${number}`),
];

/** The fields with a label and a text of their own; the picture is chosen in PublicProfile. */
type LabelledField = Exclude<TextFieldName, "avatar">;
type Failure = "invalid" | "stale" | "forbidden" | "adminRequired" | "other";

export function ProfileForm({
  person,
  isOwn,
  today,
  cancelHref,
  onPerson,
  reread,
}: {
  person: Person;
  isOwn: boolean;
  today: string;
  /** Where Peruuta goes: the same place as Back. */
  cancelHref: string;
  /** The person as saved, or "missing" or "hidden" when the user no longer sees them. */
  onPerson: (next: Person | "missing" | "hidden") => void;
  /** Reads the person again, e.g. after a refusal; null when that didn't give them. */
  reread: () => Promise<Person | null>;
}) {
  const t = useTranslations("profile");
  const navigate = useNavigate();
  const locale = useLocale();
  const canEdit = person.fieldRights.some((right) => right.canEdit);
  const [edits, setEdits] = useState<Partial<ProfileDraft>>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  // The date field keeps its own text; a new number gives it the person's value again.
  const [dateKey, setDateKey] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const call = useAuthorized();
  const context = useContext(SessionContext);
  const draft = { ...draftOf(person), ...edits };
  const name = `${person.firstName} ${person.lastName}`;

  useEffect(() => {
    if (Object.keys(errors).length > 0) {
      form.current
        ?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid] input")
        ?.focus();
    }
  }, [errors]);
  // Save can be pressed far from the message, e.g. from the phone's bottom bar. A refused date
  // of birth is shown at its field instead.
  useEffect(() => {
    if (!saved && (!failure || failure === "invalid" || failure === "adminRequired")) return;
    // A live Notice fills in its text a moment after it appears (design-system.md §5).
    const timer = setTimeout(() => {
      outcome.current?.scrollIntoView({ block: "center" });
    }, 150);
    return () => {
      clearTimeout(timer);
    };
  }, [saved, failure]);
  useEffect(() => {
    if (failure === "adminRequired") {
      form.current?.querySelector<HTMLElement>('input[name="dateOfBirth"]')?.focus();
    }
  }, [failure]);

  function changeDraft(changes: Partial<ProfileDraft>) {
    setSaved(false);
    setEdits((before) => ({ ...before, ...changes }));
  }
  function change(field: LabelledField, value: string) {
    changeDraft({ [field]: value });
  }

  function typedDate(): string {
    const typed = form.current && new FormData(form.current).get("dateOfBirth");
    return typeof typed === "string" ? typed : "";
  }

  // The person again, keeping what was typed: an untouched date field takes the new value.
  async function refresh() {
    const untouched = typedDate() === draftOf(person).dateOfBirth;
    const next = await reread();
    if (next && untouched) setDateKey((key) => key + 1);
  }

  // The header's name and the account's person version follow one's own change.
  async function refreshSession() {
    const session = context?.session;
    if (!isOwn || !session) return;
    try {
      context.signedIn(await readAccount(session.accessToken));
    } catch {
      // The next restore of the session reads them.
    }
  }

  async function save() {
    if (pending) return;
    const typed = mayEdit(person, "dateOfBirth") ? { ...edits, dateOfBirth: typedDate() } : edits;
    const changes = patchOf(person, typed, isoFromFinnishDate);
    setSaved(false);
    setFailure(null);
    if ("errors" in changes) {
      setErrors(changes.errors);
      setFailure("invalid");
      return;
    }
    setErrors({});
    if (!changes.patch) {
      setEdits({});
      setSaved(true);
      return;
    }
    const patch = changes.patch;
    setPending(true);
    try {
      const {
        data: next,
        error,
        response,
      } = await call((headers) =>
        browserApi.PATCH("/persons/{personId}", {
          headers,
          params: { path: { personId: person.id }, header: { "If-Match": person.version } },
          body: patch,
        }),
      );
      if (response.status === 204) {
        onPerson("hidden");
      } else if (next) {
        setEdits({});
        setDateKey((key) => key + 1);
        setSaved(true);
        onPerson(next);
        await refreshSession();
      } else if (response.status === 404) {
        onPerson("missing");
      } else if (response.status === 412) {
        await refresh();
        setFailure("stale");
      } else if (response.status === 422) {
        setErrors(fieldErrors(error));
        setFailure("invalid");
      } else if (response.status === 403 && error?.code === "admin_required") {
        setFailure("adminRequired");
      } else if (response.status === 403) {
        await refresh();
        setFailure("forbidden");
      } else {
        setFailure("other");
      }
    } catch {
      setFailure("other");
    } finally {
      setPending(false);
    }
  }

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
    if (mayEdit(person, name)) return input();
    return (
      <ReadOnlyField
        label={name === "dateOfBirth" ? t("fields.dateOfBirth") : t(`fields.${name}`)}
        value={shown}
        emptyText={t("notSet")}
        reason={t(`reasons.${refusalReason(person, name)}`)}
      />
    );
  }

  const text = (
    name: LabelledField,
    props: { type?: "email" | "tel"; autoComplete?: string; description?: string } = {},
  ) =>
    field(name, () => (
      <TextField
        label={t(`fields.${name}`)}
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

  const genders = useTranslations("welcome.genders");
  const grades = useTranslations("competitors");
  const dateField = useTranslations("dateField");
  const gradeName = (code: string) => {
    const match = /^(kyu|dan)(\d+)$/.exec(code);
    return match ? grades(match[1] === "kyu" ? "kyu" : "dan", { number: Number(match[2]) }) : "";
  };
  const categoryName = (code: string) => {
    const category = defaultCategories.find((each) => each.code === code);
    return category ? `${code} · ${category.name[locale === "en" ? "en" : "fi"]}` : code;
  };
  const weightName = (label: string) =>
    label === "" ? "" : grades("weightClass", { weight: label.replace("-", "−") });
  // Contact details and the registration defaults are left out for a caller who may not see them.
  const seesContact = person.phone !== undefined;
  const clubs = person.clubs
    .map((club) =>
      club.status === "requested" ? t("clubRequested", { name: club.name }) : club.name,
    )
    .join(", ");

  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-4 lg:w-1/2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {!isOwn && <ActingFor label={canEdit ? t("actingFor") : t("viewing")} name={name} />}
      <div className="flex items-center gap-4">
        <Avatar
          name={name}
          tone="solid"
          size="xl"
          avatar={person.avatar}
          avatarBelt={person.avatarBelt}
        />
        <p className="min-w-0 text-card-title font-extrabold italic">{name}</p>
      </div>
      {seesContact && <p className="text-meta text-muted">{t("intro")}</p>}

      <PublicProfile
        person={person}
        isOwn={isOwn}
        draft={draft}
        gradeName={gradeName(person.judoGrade ?? "")}
        avatarError={fieldError("avatar").errorMessage}
        onChange={changeDraft}
      />

      <ProfileSection title={t("sections.person")}>
        {text("firstName", { autoComplete: "given-name" })}
        {text("lastName", { autoComplete: "family-name" })}
        {field("dateOfBirth", () => (
          // A change event from typing clears the "saved" message.
          <div
            onChange={() => {
              setSaved(false);
            }}
          >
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
              {...(failure === "adminRequired"
                ? { errorMessage: t("adminRequiredField") }
                : fieldError("dateOfBirth"))}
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
        <ProfileSection title={t("sections.contact")}>
          {text("phone", { type: "tel", autoComplete: "tel" })}
          {text("email", { type: "email", autoComplete: "email" })}
        </ProfileSection>
      )}

      <ProfileSection title={t("sections.judo")}>
        <ReadOnlyField
          label={t("fields.club")}
          value={clubs}
          emptyText={t("noClub")}
          reason={t("clubReason")}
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

      <div ref={outcome} className="flex flex-col gap-4 empty:hidden">
        {failure && (
          <Notice tone="error" size="compact" isLive title={t("failed.title")}>
            {t(`failed.${failure}`)}
          </Notice>
        )}
        {saved && <Notice tone="info" size="compact" isLive title={t("saved")} />}
      </div>
      {canEdit && <SaveBar pending={pending} onCancel={() => void navigate(cancelHref)} />}
    </form>
  );
}

// Its own component: the bottom bar is put away only where there is something to save.
function SaveBar({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  const t = useTranslations("profile");
  useTaskActionBar();
  return (
    <ActionBar>
      <Button variant="secondary" onPress={onCancel}>
        {t("cancel")}
      </Button>
      <Button type="submit" isPending={pending}>
        {t("save")}
      </Button>
    </ActionBar>
  );
}
