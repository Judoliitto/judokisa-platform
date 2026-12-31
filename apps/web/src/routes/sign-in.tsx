import { useContext, useState, useRef } from "react";
import { Button, Link, Notice, TextField } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { data, useNavigate } from "react-router";
import { pathInLocale } from "../i18n/locale";
import { browserApi } from "../lib/api";
import { serverApi } from "../lib/api.server";
import { webConfig } from "../lib/config.server";
import { SessionContext, readAccount, restoreSession } from "../lib/session";
import { rememberNewIdentity } from "../lib/signup";
import { omatPath, type PageHandle } from "../lib/navigation";
import type { Route } from "./+types/sign-in";

// Signed in, this is the account page, reached from Omat; signed out it is the sign-in page.
export const handle: PageHandle = {
  section: "personal",
  back: ({ locale, signedIn }) =>
    signedIn ? { href: omatPath(locale), name: "omat.title" } : undefined,
};

export async function loader() {
  if (!webConfig.mockSignIn) throw data(null, { status: 404 });
  const { data: personas } = await serverApi.GET("/auth/local/personas");
  if (!personas) throw data(null, { status: 503 });
  // Locally there is nobody to ask (BR-DEV-013).
  return { personas: personas.items, askForMadeUp: webConfig.testSite };
}

export default function SignIn({ loaderData }: Route.ComponentProps) {
  const { personas, askForMadeUp } = loaderData;
  const t = useTranslations("signIn");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const person = context?.session?.account.person;
  const signedInId = context?.session?.account.accountId;
  const navigate = useNavigate();
  const [emailError, setEmailError] = useState(false);
  // A blacklisted or deactivated account gets a neutral refusal, never the reason (BR-ID-009).
  const [unavailable, setUnavailable] = useState(false);

  async function finishSignIn(accessToken: string) {
    const session = await readAccount(accessToken);
    context?.signedIn(session);
    // AppShell sends accounts with a missing date of birth to the required form first.
    if (session.account.accountState === "active") {
      await navigate(omatPath(locale), { replace: true, state: "mock-sign-in" });
    }
  }

  // "Sign in with another email" (developer-experience.md §5.4): no code locally.
  async function signInEmail(email: string) {
    if (pending || !context) return;
    setPending(true);
    setError(false);
    setEmailError(false);
    setUnavailable(false);
    try {
      const { data: signedIn, response } = await browserApi.POST("/auth/local/email", {
        body: { email },
      });
      if (response.status === 422) {
        setEmailError(true);
        return;
      }
      if (response.status === 401) {
        setUnavailable(true);
        return;
      }
      if (!signedIn) throw new Error();
      if (signedIn.accountState === "needs_profile") {
        rememberNewIdentity(signedIn.accessToken);
        await navigate(pathInLocale("/tervetuloa", locale));
        return;
      }
      await finishSignIn(signedIn.accessToken);
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  /**
   * Signs in as the persona. Switching persona first ends the current session, so nothing
   * carries across (developer-experience.md §5.4).
   */
  async function signIn(accountId: string, switching = false) {
    if (pending || !context) return;
    setPending(true);
    setError(false);
    setUnavailable(false);
    try {
      if (switching) {
        const { response } = await browserApi.POST("/auth/sign-out");
        if (!response.ok && response.status !== 401) throw new Error();
        context.signedIn(null);
      }
      const { data: tokens } = await browserApi.POST("/auth/local", { body: { accountId } });
      if (!tokens) throw new Error();
      await finishSignIn(tokens.accessToken);
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  async function signOut(everywhere: boolean) {
    if (!context?.session || pending) return;
    setPending(true);
    setError(false);
    try {
      if (everywhere) {
        const accountId = context.session.account.accountId;
        const current = await restoreSession();
        if (current?.account.accountId !== accountId) {
          context.signedIn(current);
          return;
        }
        const { response } = await browserApi.POST("/me/sign-out-everywhere", {
          headers: { Authorization: `Bearer ${current.accessToken}` },
        });
        if (!response.ok) throw new Error();
      } else {
        const { response } = await browserApi.POST("/auth/sign-out");
        if (!response.ok && response.status !== 401) throw new Error();
      }
      context.signedIn(null);
      heading.current?.focus();
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  const title = person ? t("account") : t("heading");
  return (
    <div className="mx-auto flex max-w-page flex-col gap-5 px-4 py-10 lg:px-10">
      <title>{title}</title>
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-display text-section font-extrabold text-navy-600 uppercase italic"
      >
        {title}
      </h1>
      {person ? (
        <>
          <p role="status">{t("signedIn", { name: person.firstName + " " + person.lastName })}</p>
          <div className="flex flex-wrap gap-3">
            <Button isDisabled={pending} onPress={() => void signOut(false)}>
              {t("signOut")}
            </Button>
            <Button variant="secondary" isDisabled={pending} onPress={() => void signOut(true)}>
              {t("everywhere")}
            </Button>
          </div>
          <section aria-labelledby="switch-persona" className="flex flex-col gap-3">
            <h2
              id="switch-persona"
              className="font-display text-card-title font-bold text-navy-600"
            >
              {t("switchPersona")}
            </h2>
            <p>{t("switchHint")}</p>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" aria-busy={pending}>
              {personas
                .filter(({ id }) => id !== signedInId)
                .map(({ id, firstName, lastName, description }) => (
                  <Button
                    key={id}
                    description={description?.[locale] ?? description?.fi}
                    variant="secondary"
                    isDisabled={pending}
                    onPress={() => void signIn(id, true)}
                  >
                    {firstName} {lastName}
                  </Button>
                ))}
            </div>
          </section>
          <p>
            <Link href={pathInLocale("/", locale)}>{t("calendar")}</Link>
          </p>
        </>
      ) : (
        <>
          <p>{t("choose")}</p>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" aria-busy={pending}>
            {personas.map(({ id, firstName, lastName, description }) => (
              <Button
                key={id}
                description={description?.[locale] ?? description?.fi}
                variant="secondary"
                isDisabled={pending || context?.restoring === true}
                onPress={() => void signIn(id)}
              >
                {firstName} {lastName}
              </Button>
            ))}
          </div>
          <h2 className="mt-5 font-display text-card-title font-extrabold text-navy-600 uppercase italic">
            {t("anotherEmail")}
          </h2>
          <form
            className="flex max-w-side flex-col gap-3"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const email = new FormData(event.currentTarget).get("email");
              void signInEmail(typeof email === "string" ? email : "");
            }}
          >
            {askForMadeUp && (
              <Notice tone="warning" size="compact" title={t("madeUpTitle")}>
                {t("madeUpText")}
              </Notice>
            )}
            <TextField
              label={t("email")}
              name="email"
              type="email"
              autoComplete="email"
              isRequired
              description={t("emailHint")}
              {...(emailError ? { errorMessage: t("emailInvalid") } : {})}
            />
            <div>
              <Button type="submit" isDisabled={pending || context?.restoring === true}>
                {t("continue")}
              </Button>
            </div>
          </form>
        </>
      )}
      {unavailable && <p role="alert">{t("accountUnavailable")}</p>}
      {error && <p role="alert">{person ? t("signOutFailed") : t("failed")}</p>}
    </div>
  );
}
