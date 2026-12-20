import { useContext, useState, useRef } from "react";
import { Button, Link } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { data } from "react-router";
import { pathInLocale } from "../i18n/locale";
import { browserApi } from "../lib/api";
import { serverApi } from "../lib/api.server";
import { webConfig } from "../lib/config.server";
import { SessionContext } from "../lib/session";
import type { Route } from "./+types/sign-in";

export async function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  const { data: personas } = await serverApi.GET("/auth/local/personas");
  if (!personas) throw data(null, { status: 503 });
  return personas.items;
}

export default function SignIn({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("signIn");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const person = context?.session?.account.person;

  async function signIn(accountId: string) {
    if (pending || !context) return;
    setPending(true);
    setError(false);
    try {
      const { data: tokens } = await browserApi.POST("/auth/local", { body: { accountId } });
      if (!tokens) throw new Error();
      const { accessToken } = tokens;
      const { data: account } = await browserApi.GET("/me", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!account) throw new Error();
      context.signedIn({ accessToken, account });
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
          <p>
            <Link href={pathInLocale("/", locale)}>{t("calendar")}</Link>
          </p>
        </>
      ) : (
        <>
          <p>{t("choose")}</p>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" aria-busy={pending}>
            {loaderData.map(({ id, firstName, lastName }) => (
              <Button
                key={id}
                variant="secondary"
                isDisabled={pending}
                onPress={() => void signIn(id)}
              >
                {firstName} {lastName}
              </Button>
            ))}
          </div>
          {error && <p role="alert">{t("failed")}</p>}
        </>
      )}
    </div>
  );
}
