// A missing date of birth, asked before the categories from someone who may enter it
// (features/registration.md §5, BR-REG-006): updatePerson, with the version the options gave.
import { useRef, useState } from "react";
import { Button, DateField, isoFromFinnishDate } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import type { RegistrationPerson } from "../../lib/registration";

type BirthError = "birthRequired" | "birthInvalid" | "birthFuture";

export function BirthDatePrompt({
  person,
  today,
  showMissing,
  reload,
}: {
  person: RegistrationPerson;
  today: string;
  /** The user tried to go on without it: the field says that it is missing. */
  showMissing: boolean;
  /** Reads the options again, with categories proposed from the saved date. */
  reload: () => Promise<void>;
}) {
  const t = useTranslations("registration");
  const dateField = useTranslations("dateField");
  const locale = useLocale();
  const call = useAuthorized();
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<BirthError | null>(null);
  const [failed, setFailed] = useState<"birthFailed" | "birthChanged" | null>(null);
  const [pending, setPending] = useState(false);
  const name = `${person.firstName} ${person.lastName}`;
  const shownError = error ?? (showMissing ? "birthRequired" : null);

  async function save(values: FormData) {
    const version = person.personVersion;
    if (pending || version === null) return;
    const typed = values.get("dateOfBirth");
    const birth = typeof typed === "string" ? typed.trim() : "";
    const dateOfBirth = isoFromFinnishDate(birth);
    const local = !birth ? "birthRequired" : !dateOfBirth ? "birthInvalid" : null;
    setError(local);
    setFailed(null);
    if (local || !dateOfBirth) return;

    setPending(true);
    try {
      const { response } = await call((headers) =>
        browserApi.PATCH("/persons/{personId}", {
          headers,
          params: { path: { personId: person.personId }, header: { "If-Match": version } },
          body: { dateOfBirth },
        }),
      );
      if (response.status === 422) setError("birthFuture");
      // Saved here, or meanwhile by someone else (403, 412): the options tell what is next.
      else if (response.ok) await reload();
      else if (response.status === 403 || response.status === 412) {
        await reload();
        // Seen only when the date is still missing.
        setFailed("birthChanged");
      } else setFailed("birthFailed");
    } catch {
      setFailed("birthFailed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col items-start gap-3 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save(new FormData(event.currentTarget));
      }}
    >
      <p className="font-bold">{t("addBirthDate", { name })}</p>
      <DateField
        label={t("birthLabel")}
        name="dateOfBirth"
        locale={locale}
        minValue="1900-01-01"
        maxValue={today}
        calendarLabels={{
          open: dateField("open"),
          month: dateField("month"),
          year: dateField("year"),
          previousMonth: dateField("previousMonth"),
          nextMonth: dateField("nextMonth"),
        }}
        description={t("birthHint")}
        {...(shownError ? { errorMessage: t(shownError) } : {})}
      />
      <Button type="submit" variant="secondary" isDisabled={pending}>
        {t("saveBirth")}
      </Button>
      {failed && <p role="alert">{t(failed)}</p>}
    </form>
  );
}
