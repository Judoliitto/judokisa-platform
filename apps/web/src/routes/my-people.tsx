// My people (F4; features/delegations.md §5): a card for the user, one for each person they act
// for, and their own guardian requests with their state. Rendered in the browser: everything on
// it depends on the session.
import { useContext, useEffect, useRef, useState } from "react";
import { Button, Link, Notice, PersonCardGrid, Skeleton } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { AddChildLink } from "../components/family/AddChildLink";
import { AddedNotice } from "../components/family/AddedNotice";
import { ChildCard, MeCard, RequestCard } from "../components/my-people/PeopleCards";
import { RevokeDialog, type Revoking } from "../components/my-people/RevokeDialog";
import { addChildPath } from "../lib/add-child";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import { useFamilyState } from "../lib/family-state";
import { fullName, type MyPeople as People } from "../lib/my-people";
import { accountPath, omatPath, type PageHandle } from "../lib/navigation";
import { SessionContext } from "../lib/session";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale }) => omatPath(locale),
};

// Signing in exists only locally until the identity service is deployed, as for /kirjaudu.
export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

export default function MyPeople() {
  const t = useTranslations("myPeople");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const signedIn = context?.session?.account.accountId;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{t("title")}</title>
      <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
        {t("title")}
      </h1>
      {context?.restoring ? (
        <Skeleton label={t("loading")} />
      ) : !signedIn ? (
        <p>
          {t("signInFirst")} <Link href={accountPath(locale)}>{t("toSignIn")}</Link>
        </p>
      ) : (
        <People key={signedIn} />
      )}
    </div>
  );
}

/** What has just happened, above the cards. */
type Message = "steppedDown" | "cancelled" | "changed" | "ended" | "refused";

function People() {
  const t = useTranslations("myPeople");
  const locale = useLocale();
  const call = useAuthorized();
  const added = useFamilyState()?.added;
  const [people, setPeople] = useState<People | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [revoking, setRevoking] = useState<Revoking | null>(null);
  const [message, setMessage] = useState<{ kind: Message; name: string } | null>(null);

  useEffect(() => {
    let active = true;
    call((headers) => browserApi.GET("/me/people", { headers })).then(
      ({ data: next }) => {
        if (active) setPeople(next ?? "failed");
      },
      () => {
        if (active) setPeople("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, call]);

  // After the list is read again the card's button may be gone: the focus goes to what says
  // how it went.
  const messageElement = useRef<HTMLDivElement>(null);
  const focusMessage = useRef(false);
  useEffect(() => {
    if (!focusMessage.current) return;
    focusMessage.current = false;
    // After the dialog has given the focus back.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        messageElement.current?.focus();
      });
    });
  }, [people]);

  const notice = message && (
    <div ref={messageElement} tabIndex={-1}>
      <Notice
        key={`${message.kind}/${message.name}`}
        tone={message.kind === "steppedDown" || message.kind === "cancelled" ? "info" : "error"}
        size="compact"
        isLive
        title={t(`message.${message.kind}`)}
      >
        {message.name}
      </Notice>
    </div>
  );

  if (people === null) return <Skeleton label={t("loading")} />;
  if (people === "failed") {
    return (
      <>
        {notice}
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t("loadFailed")}</p>
          <Button
            variant="secondary"
            onPress={() => {
              setPeople(null);
              setAttempt(attempt + 1);
            }}
          >
            {t("retry")}
          </Button>
        </div>
      </>
    );
  }

  const isAlone = people.people.length === 0 && people.requests.length === 0;
  const addChild = people.canAddChild && <AddChildLink href={addChildPath(locale)} />;
  return (
    <>
      {added && !message && <AddedNotice added={added} />}
      <p className="text-meta text-muted">{t("intro")}</p>
      {/* With nobody else yet, the action is in the empty state below. */}
      {!isAlone && addChild}
      {notice}
      <PersonCardGrid>
        <MeCard person={people.me} />
        {people.people.map((entry) => (
          <ChildCard
            key={entry.delegationId}
            entry={entry}
            onStepDown={({ delegationId, delegationVersion, person }) => {
              setRevoking({
                kind: "stepDown",
                delegationId,
                version: delegationVersion,
                name: fullName(person),
              });
            }}
          />
        ))}
        {people.requests.map((request) => (
          <RequestCard
            key={request.id}
            request={request}
            onCancel={({ id, version }) => {
              setRevoking({
                kind: "cancel",
                delegationId: id,
                version,
                name: fullName(request),
              });
            }}
          />
        ))}
      </PersonCardGrid>
      {isAlone && (
        <div className="flex max-w-side flex-col gap-2">
          <p className="font-bold">{t("empty")}</p>
          {people.canAddChild && <p>{t("guardianCan")}</p>}
          {addChild}
        </div>
      )}
      {revoking && (
        <RevokeDialog
          revoking={revoking}
          onClose={() => {
            setRevoking(null);
          }}
          onDone={(outcome) => {
            const done = revoking.kind === "stepDown" ? "steppedDown" : "cancelled";
            setMessage({ kind: outcome === "done" ? done : outcome, name: revoking.name });
            setRevoking(null);
            focusMessage.current = true;
            setAttempt(attempt + 1);
          }}
        />
      )}
    </>
  );
}
