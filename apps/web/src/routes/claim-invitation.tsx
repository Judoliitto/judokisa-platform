// The page of an own-login invitation's link, /kutsu#<token> (features/identity-accounts.md §5,
// BR-ID-019; the mockup F4-landing-*). Whoever holds the token gets the invited person's account,
// so the token is read from after the `#` in the browser, taken out of the address and history at
// once, and kept in page memory only: never in browser storage, a query string or a log. It is sent
// only in the bodies of the preview and of createAccount. The server renders no names, the page is
// not indexed and gives no referrer.
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Link, Notice, Skeleton, TextField } from "@judokisa/ui";
import { data, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { browserApi } from "../lib/api";
import { webConfig } from "../lib/config.server";
import { deadLink, tokenOf, type DeadLink } from "../lib/invitation";
import { accountPath, homePath, omatPath, type PageHandle } from "../lib/navigation";
import { SessionContext, readAccount, restoreSession } from "../lib/session";

export const handle: PageHandle = { section: "personal", bottomNav: false };

// Signing in exists only locally until the identity service is deployed, as for /kirjaudu.
export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

export function headers() {
  return { "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
}

type View =
  | { kind: "loading" | "failed" | "noToken" | "done" }
  | { kind: "ready"; name: string; inviter: string | null }
  | { kind: DeadLink };

export default function ClaimInvitation() {
  const t = useTranslations("invitation.landing");
  const locale = useLocale() === "en" ? "en" : "fi";
  const navigate = useNavigate();
  const context = useContext(SessionContext);
  const signedIn = context?.session?.account.accountId;
  const restoring = context?.restoring ?? true;
  // The token. A ref survives the address being cleared; the state says that it arrived.
  const token = useRef<string | null>(null);
  const [link, setLink] = useState(0);
  const [view, setView] = useState<View>({ kind: "loading" });
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<"emailInvalid" | "emailInUse" | null>(null);
  const [error, setError] = useState<"unavailable" | "failed" | "signOutFailed" | null>(null);
  const [isPending, setPending] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const focusHeading = useRef(false);

  useEffect(() => {
    function take() {
      const found = tokenOf(window.location.hash);
      if (found === null) return;
      token.current = found;
      // Replaces the history entry, so that neither the address bar nor "back" has the token.
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
      setView({ kind: "loading" });
      setEmailError(null);
      setError(null);
      setLink((current) => current + 1);
    }
    take();
    if (token.current === null) setView({ kind: "noToken" });
    // Another link opened in the same tab changes only the part after `#`.
    window.addEventListener("hashchange", take);
    return () => {
      window.removeEventListener("hashchange", take);
    };
  }, []);

  /** The link can't be used any more: the token is forgotten. */
  function end(kind: DeadLink) {
    token.current = null;
    focusHeading.current = true;
    setView({ kind });
  }

  const [attempt, setAttempt] = useState(0);
  // The preview is asked only signed out: a signed-in user is told to sign out first.
  useEffect(() => {
    const claimInvitationToken = token.current;
    if (claimInvitationToken === null || restoring || signedIn) return;
    let active = true;
    browserApi.POST("/claim-invitations/preview", { body: { claimInvitationToken } }).then(
      ({ data: preview, error: problem, response }) => {
        if (!active) return;
        if (preview) {
          setView({
            kind: "ready",
            name: preview.personFirstName,
            inviter: preview.inviterFirstName,
          });
          return;
        }
        const dead = deadLink(response.status, (problem as { code?: string } | undefined)?.code);
        if (dead) end(dead);
        else setView({ kind: "failed" });
      },
      () => {
        if (active) setView({ kind: "failed" });
      },
    );
    return () => {
      active = false;
    };
  }, [link, attempt, restoring, signedIn]);

  useEffect(() => {
    if (!focusHeading.current) return;
    focusHeading.current = false;
    heading.current?.focus();
  });

  async function submit() {
    const claimInvitationToken = token.current;
    if (isPending || !context || claimInvitationToken === null) return;
    setPending(true);
    setError(null);
    setEmailError(null);
    const refuse = (kind: "emailInvalid" | "emailInUse") => {
      setEmailError(kind);
      field.current?.querySelector("input")?.focus();
    };
    try {
      // Signed in meanwhile, in another tab: the invitation is never tied to that session.
      const current = await restoreSession();
      if (current) {
        focusHeading.current = true;
        context.signedIn(current);
        return;
      }
      const { data: identity, response: signIn } = await browserApi.POST("/auth/local/email", {
        body: { email },
      });
      if (signIn.status === 422) {
        refuse("emailInvalid");
        return;
      }
      if (signIn.status === 401) {
        setError("unavailable");
        return;
      }
      if (!identity) throw new Error();
      if (identity.accountState !== "needs_profile") {
        // The address has a login, which has just signed in. End that session at once.
        const { response } = await browserApi.POST("/auth/sign-out");
        if (!response.ok && response.status !== 401) {
          context.signedIn(await readAccount(identity.accessToken));
          return;
        }
        context.signedIn(null);
        refuse("emailInUse");
        return;
      }
      const {
        data: created,
        error: problem,
        response,
      } = await browserApi.POST("/accounts", {
        headers: { Authorization: `Bearer ${identity.accessToken}` },
        body: { claimInvitationToken },
      });
      if (created) {
        token.current = null;
        setView({ kind: "done" });
        const omat = omatPath(locale);
        try {
          context.signedIn(await readAccount(created.accessToken));
          await navigate(omat, { replace: true });
        } catch {
          // The account is made and its cookie is set: a fresh page reads it.
          window.location.replace(omat);
        }
        return;
      }
      const code = (problem as { code?: string } | undefined)?.code;
      const dead = deadLink(response.status, code);
      if (dead) end(dead);
      else if (code === "email_in_use" || code === "account_exists") refuse("emailInUse");
      else setError("failed");
    } catch {
      setError("failed");
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    if (isPending || !context) return;
    setPending(true);
    setError(null);
    try {
      const { response } = await browserApi.POST("/auth/sign-out");
      if (!response.ok && response.status !== 401) throw new Error();
      focusHeading.current = true;
      context.signedIn(null);
    } catch {
      setError("signOutFailed");
    } finally {
      setPending(false);
    }
  }

  const usable = view.kind === "loading" || view.kind === "ready" || view.kind === "failed";
  const mustSignOut = usable && signedIn !== undefined;
  const dead =
    view.kind === "loading" ||
    view.kind === "ready" ||
    view.kind === "failed" ||
    view.kind === "done"
      ? null
      : view.kind;
  const title = mustSignOut ? t("signedInTitle") : dead ? t(`${dead}.title`) : t("title");
  const home = (
    <p>
      <Link variant="action" href={homePath(locale)}>
        {t("home")}
      </Link>
    </p>
  );
  const bold = (chunks: ReactNode) => <b>{chunks}</b>;

  let content;
  if (mustSignOut) {
    content = (
      <>
        <p>{t("signedIn")}</p>
        <Button isPending={isPending} onPress={() => void signOut()}>
          {t("signOut")}
        </Button>
        {home}
      </>
    );
  } else if (dead) {
    const toSignIn = dead === "used" || dead === "hasAccount";
    content = (
      <>
        <p>{t(`${dead}.text`)}</p>
        {(dead === "expired" || dead === "revoked" || dead === "notFound") && (
          <Notice tone="info" size="compact" title={t("askTitle")}>
            {t("ask")}
          </Notice>
        )}
        {toSignIn && (
          <Link variant="primary" href={accountPath(locale)}>
            <span className="unskew-control">{t("signIn")}</span>
          </Link>
        )}
        {home}
      </>
    );
  } else if (view.kind === "failed") {
    content = (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{t("loadFailed")}</p>
        <Button
          variant="secondary"
          onPress={() => {
            setView({ kind: "loading" });
            setAttempt(attempt + 1);
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  } else if (view.kind === "ready" && !restoring) {
    content = (
      <>
        <p>
          {view.inviter === null
            ? t.rich("invitedByFederation", { name: view.name, b: bold })
            : t.rich("invitedBy", { inviter: view.inviter, name: view.name, b: bold })}{" "}
          {t("what")}
        </p>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div ref={field}>
            <TextField
              label={t("email")}
              name="email"
              type="email"
              autoComplete="email"
              isRequired
              value={email}
              onChange={setEmail}
              description={t("emailHint")}
              {...(emailError && { errorMessage: t(emailError) })}
            />
          </div>
          <Button type="submit" isPending={isPending}>
            {t("continue")}
          </Button>
        </form>
        <p className="text-meta text-muted">{t("once")}</p>
        <PrivacyNote />
      </>
    );
  } else {
    content = <Skeleton label={t("checking")} />;
  }

  return (
    <div className="mx-auto flex w-full max-w-side flex-col gap-4 px-4 py-10 hyphens-auto wrap-anywhere">
      <title>{title}</title>
      <meta name="robots" content="noindex" />
      <meta name="referrer" content="no-referrer" />
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-display text-title font-extrabold text-navy-600 uppercase italic"
      >
        {title}
      </h1>
      {content}
      {error && (
        <p role="alert" className="text-error-fg">
          {t(error)}
        </p>
      )}
    </div>
  );
}

/** The same placeholder as at sign-up, until the privacy notice exists. */
function PrivacyNote() {
  const signUpText = useTranslations("welcome");
  return <p className="text-meta text-muted">{signUpText("privacy")}</p>;
}
