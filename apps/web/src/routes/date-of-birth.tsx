// A missing date of birth (features/identity-accounts.md §5 "Date of birth missing", BR-ID-023,
// AC-ID-011). A person migrated without one is brought here right after sign-in, and from
// every other page until it is entered (AppShell): the API answers them 409 meanwhile.
import { useContext, useEffect, useRef, useState } from "react";
import { Button, DateField, Link, isoFromFinnishDate } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { data, useNavigate } from "react-router";
import { pathInLocale } from "../i18n/locale";
import { browserApi } from "../lib/api";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import { SessionContext, readAccount } from "../lib/session";
import type { PageHandle } from "../lib/navigation";
import type { Route } from "./+types/date-of-birth";

export const handle: PageHandle = { section: "personal" };

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  // The calendar's last date comes from the injectable clock, as the server's check does.
  return { today: finnishToday(webConfig.clock.now()) };
}

type BirthError = "required" | "invalid" | "future";

const FIELD_ERROR: Record<string, BirthError> = {
  required: "required",
  invalid_date: "invalid",
  out_of_range: "future",
};

export default function DateOfBirth({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("dateOfBirth");
  const signInText = useTranslations("signIn");
  const errorText = useTranslations("welcome.errors");
  const dateField = useTranslations("dateField");
  const locale = useLocale();
  const navigate = useNavigate();
  const context = useContext(SessionContext);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<BirthError | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const session = context?.session;
  const account = session?.account;
  const signInPath = pathInLocale("/kirjaudu", locale);

  // Nothing to ask once the date is there, e.g. after it was entered on another device.
  useEffect(() => {
    if (account?.accountState === "active") void navigate(signInPath, { replace: true });
  }, [account?.accountState, navigate, signInPath]);
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [error]);

  // Signing out stays possible: the account page would only bring him back here.
  async function signOut() {
    if (pending || !context) return;
    setPending(true);
    setFailed(false);
    try {
      const { response } = await browserApi.POST("/auth/sign-out");
      if (!response.ok && response.status !== 401) throw new Error();
      context.signedIn(null);
      await navigate(signInPath);
    } catch {
      setSignOutFailed(true);
    } finally {
      setPending(false);
    }
  }

  async function submit(values: FormData) {
    if (pending || !context || !session) return;
    const typed = values.get("dateOfBirth");
    const birth = typeof typed === "string" ? typed.trim() : "";
    const dateOfBirth = isoFromFinnishDate(birth);
    const local: BirthError | null = !birth ? "required" : !dateOfBirth ? "invalid" : null;
    setError(local);
    setFailed(false);
    if (local || !dateOfBirth) return;

    setPending(true);
    try {
      const { error: problem, response } = await browserApi.PATCH("/persons/{personId}", {
        params: {
          path: { personId: session.account.person.id },
          header: { "If-Match": session.account.personVersion },
        },
        headers: { Authorization: `Bearer ${session.accessToken}` },
        body: { dateOfBirth },
      });
      if (response.status === 422) {
        const issue = (problem as { errors?: { code: string }[] } | undefined)?.errors?.[0];
        setError(FIELD_ERROR[issue?.code ?? ""] ?? "invalid");
        return;
      }
      // Saved here, or meanwhile by a guardian: either way the account tells what is next.
      const next = await readAccount(session.accessToken);
      context.signedIn(next);
      if (next.account.accountState === "active") {
        await navigate(signInPath);
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-page flex-col gap-5 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{t("heading")}</title>
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-display text-section font-extrabold text-navy-600 uppercase italic"
      >
        {t("heading")}
      </h1>
      {context?.restoring ? null : !account ? (
        <div className="flex max-w-side flex-col gap-4">
          <p>{t("signInFirst")}</p>
          <p>
            <Link href={signInPath}>{t("toSignIn")}</Link>
          </p>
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
            <DateField
              label={t("label")}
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
              description={t("hint")}
              {...(error ? { errorMessage: errorText(error) } : {})}
            />
            <div>
              <Button type="submit" isDisabled={pending}>
                {t("save")}
              </Button>
            </div>
          </form>
          {failed && <p role="alert">{t("failed")}</p>}
          <div>
            <Button variant="secondary" isDisabled={pending} onPress={() => void signOut()}>
              {signInText("signOut")}
            </Button>
          </div>
          {signOutFailed && <p role="alert">{signInText("signOutFailed")}</p>}
        </>
      )}
    </div>
  );
}
