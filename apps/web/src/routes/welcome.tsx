// First-time profile (features/identity-accounts.md §5, BR-ID-011, BR-ID-012; F3 prototype A3).
// Reached after "Sign in with another email" with an address that has no account yet.
import { useContext, useEffect, useRef, useState } from "react";
import { Button, DateField, Link, Select, TextField, isoFromFinnishDate } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { data, useNavigate } from "react-router";
import { pathInLocale } from "../i18n/locale";
import { browserApi } from "../lib/api";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import { SessionContext, readAccount } from "../lib/session";
import { newIdentityToken, rememberNewIdentity } from "../lib/signup";
import type { PageHandle } from "../lib/navigation";
import type { Route } from "./+types/welcome";

export const handle: PageHandle = { section: "personal" };

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  // The calendar's last date comes from the injectable clock, as the server's check does.
  return { today: finnishToday(webConfig.clock.now()) };
}

type Field = "firstName" | "lastName" | "dateOfBirth" | "gender";
type FieldErrors = Partial<Record<Field, "required" | "invalid" | "tooLong" | "future">>;
/** What the page shows instead of the form. */
type Outcome = "noIdentity" | "under13" | "expired" | "exists";

const FIELD_ERROR: Record<string, FieldErrors[Field]> = {
  required: "required",
  invalid_date: "invalid",
  invalid_value: "required",
  out_of_range: "future",
  too_long: "tooLong",
};

export default function Welcome({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("welcome");
  const dateField = useTranslations("dateField");
  const locale = useLocale();
  const navigate = useNavigate();
  const context = useContext(SessionContext);
  const heading = useRef<HTMLHeadingElement>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  // The token lives in page memory only: after a reload, start again from signing in.
  useEffect(() => {
    if (!newIdentityToken()) setOutcome("noIdentity");
  }, []);
  useEffect(() => {
    if (outcome) heading.current?.focus();
  }, [outcome]);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors]);

  async function submit(form: FormData) {
    const token = newIdentityToken();
    if (pending || !context) return;
    if (!token) {
      setOutcome("noIdentity");
      return;
    }
    const text = (name: Field) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    const birth = text("dateOfBirth");
    const dateOfBirth = isoFromFinnishDate(birth);
    const local: FieldErrors = {};
    if (!text("firstName")) local.firstName = "required";
    if (!text("lastName")) local.lastName = "required";
    if (!birth) local.dateOfBirth = "required";
    else if (!dateOfBirth) local.dateOfBirth = "invalid";
    const gender = text("gender");
    if (gender !== "woman" && gender !== "man" && gender !== "unspecified") {
      local.gender = "required";
    }
    setErrors(local);
    setFailed(false);
    if (Object.keys(local).length > 0 || !dateOfBirth) return;

    setPending(true);
    try {
      const {
        data: created,
        error,
        response,
      } = await browserApi.POST("/accounts", {
        headers: { Authorization: `Bearer ${token}` },
        body: {
          firstName: text("firstName"),
          lastName: text("lastName"),
          dateOfBirth,
          gender: gender as "woman" | "man" | "unspecified",
        },
      });
      if (created) {
        rememberNewIdentity(null);
        context.signedIn(await readAccount(created.accessToken));
        await navigate(pathInLocale("/kirjaudu", locale));
        return;
      }
      const code = (error as { code?: string } | undefined)?.code;
      if (code === "under_13_needs_guardian") {
        // Nothing was stored and the sign-in identity is gone (BR-ID-012).
        rememberNewIdentity(null);
        setOutcome("under13");
      } else if (code === "validation_failed") {
        const issues = (error as { errors?: { pointer: string; code: string }[] }).errors ?? [];
        const fromServer: FieldErrors = {};
        for (const issue of issues) {
          const field = issue.pointer.slice(1) as Field;
          fromServer[field] = FIELD_ERROR[issue.code] ?? "invalid";
        }
        setErrors(fromServer);
      } else if (response.status === 401) {
        rememberNewIdentity(null);
        setOutcome("expired");
      } else if (response.status === 409) {
        rememberNewIdentity(null);
        setOutcome("exists");
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  const fieldError = (field: Field) => {
    const error = errors[field];
    return error ? { errorMessage: t(`errors.${error}`) } : {};
  };
  const signInLink = <Link href={pathInLocale("/kirjaudu", locale)}>{t("toSignIn")}</Link>;
  const title = outcome === "under13" ? t("under13.heading") : t("heading");

  return (
    <div className="mx-auto flex max-w-page flex-col gap-5 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{title}</title>
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-display text-section font-extrabold text-navy-600 uppercase italic"
      >
        {title}
      </h1>
      {outcome === "under13" ? (
        <div className="flex max-w-side flex-col gap-4">
          <p>{t("under13.body")}</p>
          <h2 className="font-display text-card-title font-extrabold text-navy-600 uppercase italic">
            {t("under13.howTitle")}
          </h2>
          <p>{t("under13.how")}</p>
          <p>{t("under13.nothingSaved")}</p>
          <p>
            <Link href={pathInLocale("/", locale)}>{t("toCalendar")}</Link>
          </p>
        </div>
      ) : outcome ? (
        <div className="flex max-w-side flex-col gap-4">
          <p>{t(`outcome.${outcome}`)}</p>
          <p>{signInLink}</p>
        </div>
      ) : (
        <>
          <p className="max-w-side">{t("intro")}</p>
          <form
            ref={form}
            className="flex max-w-side flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
          >
            <TextField
              label={t("firstName")}
              name="firstName"
              autoComplete="given-name"
              isRequired
              {...fieldError("firstName")}
            />
            <TextField
              label={t("lastName")}
              name="lastName"
              autoComplete="family-name"
              isRequired
              {...fieldError("lastName")}
            />
            <DateField
              label={t("dateOfBirth")}
              name="dateOfBirth"
              autoComplete="bday"
              locale={locale}
              minValue="1900-01-01"
              maxValue={loaderData.today}
              calendarLabels={{
                open: dateField("open"),
                month: dateField("month"),
                year: dateField("year"),
                previousMonth: dateField("previousMonth"),
                nextMonth: dateField("nextMonth"),
              }}
              isRequired
              description={t("dateOfBirthHint")}
              {...fieldError("dateOfBirth")}
            />
            <Select
              label={t("gender")}
              name="gender"
              defaultValue=""
              options={[
                { value: "", label: t("genderChoose") },
                { value: "woman", label: t("genders.woman") },
                { value: "man", label: t("genders.man") },
                { value: "unspecified", label: t("genders.unspecified") },
              ]}
              {...(errors.gender ? { errorMessage: t("errors.gender") } : {})}
            />
            <p className="text-meta text-muted">{t("privacy")}</p>
            <div>
              <Button type="submit" isDisabled={pending}>
                {t("continue")}
              </Button>
            </div>
          </form>
          {failed && <p role="alert">{t("failed")}</p>}
        </>
      )}
    </div>
  );
}
