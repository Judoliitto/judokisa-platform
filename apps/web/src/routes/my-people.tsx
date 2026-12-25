// My people (F4; features/delegations.md §5): a card for the user, one for each person they act
// for, and their own guardian requests with their state. Rendered in the browser: everything on
// it depends on the session.
import { useContext, useEffect, useRef, useState } from "react";
import { Button, Link, Notice, PersonCardGrid, Skeleton } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { AddChildLink } from "../components/family/AddChildLink";
import { AddedNotice } from "../components/family/AddedNotice";
import { InviteDialog, RevokeInvitationDialog } from "../components/my-people/InviteDialogs";
import {
  ChildCard,
  MeCard,
  RequestCard,
  inviteButtonId,
} from "../components/my-people/PeopleCards";
import { RevokeDialog, type Revoking } from "../components/my-people/RevokeDialog";
import { addChildPath } from "../lib/add-child";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import { useFamilyState } from "../lib/family-state";
import { createInvitation } from "../lib/invitation";
import { fullName, stepDownText, type MyPeople as People, type MyPerson } from "../lib/my-people";
import { accountPath, omatPath, type PageHandle } from "../lib/navigation";
import { SessionContext } from "../lib/session";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale }) => ({ href: omatPath(locale), name: "omat.title" }),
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

/** A new idempotency key: a renewal is a new request every time. */
const newKey = () => crypto.randomUUID();

/** What has just happened, above the cards. */
type Message =
  | { kind: "steppedDown"; relationship: MyPerson["relationship"] }
  | { kind: "cancelled" | "changed" | "ended" | "refused" };

function People() {
  const t = useTranslations("myPeople");
  const locale = useLocale();
  const call = useAuthorized();
  const added = useFamilyState()?.added;
  const [people, setPeople] = useState<People | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [revoking, setRevoking] = useState<Revoking | null>(null);
  const [message, setMessage] = useState<(Message & { name: string }) | null>(null);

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

  // Own-login invitations: the dialog that is open, and what has just happened on which card.
  const inviteText = useTranslations("invitation");
  const addChildText = useTranslations("addChild");
  const [inviting, setInviting] = useState<MyPerson | null>(null);
  const [revokingInvitation, setRevokingInvitation] = useState<MyPerson | null>(null);
  const [renewing, setRenewing] = useState<string | null>(null);
  const [invited, setInvited] = useState<{
    personId: string;
    done: "created" | "renewed" | "revoked";
  } | null>(null);
  const focusInvite = useRef<string | null>(null);

  function afterInvitation(personId: string, done: "created" | "renewed" | "revoked") {
    setMessage(null);
    setInvited({ personId, done });
    focusInvite.current = personId;
    setAttempt((current) => current + 1);
  }

  function invitationProblem(kind: "changed" | "ended" | "refused", person: MyPerson["person"]) {
    setInvited(null);
    setMessage({ kind, name: fullName(person) });
    focusMessage.current = true;
    setAttempt((current) => current + 1);
  }

  async function renew({ person, claimInvitation }: MyPerson) {
    if (renewing || !claimInvitation) return;
    setRenewing(person.id);
    setInvited(null);
    setMessage(null);
    const outcome = await createInvitation(call, person.id, claimInvitation.email, newKey());
    setRenewing(null);
    if (outcome === "done") afterInvitation(person.id, "renewed");
    else if (outcome === "ended" || outcome === "refused") invitationProblem(outcome, person);
    else invitationProblem("changed", person);
  }

  // After the list is read again the card's button may be gone: the focus goes to what says
  // how it went.
  const messageElement = useRef<HTMLDivElement>(null);
  const focusMessage = useRef(false);
  useEffect(() => {
    const personId = focusInvite.current;
    if (personId === null) return;
    focusInvite.current = null;
    // After the dialog has given the focus back.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.getElementById(inviteButtonId(personId))?.focus();
      });
    });
  }, [people]);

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
        title={t(
          message.kind === "steppedDown"
            ? stepDownText(message.relationship, "done")
            : `message.${message.kind}`,
        )}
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
  // Why there is no link, in its place (BR-ID-050). The API decides who may add.
  const addChild = people.canAddChild ? (
    <AddChildLink href={addChildPath(locale)} />
  ) : (
    <p className="text-meta text-muted">{addChildText("failed.adultsOnly.text")}</p>
  );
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
            invitation={{
              onInvite: setInviting,
              onRevoke: setRevokingInvitation,
              onRenew: (target) => void renew(target),
              isRenewing: renewing === entry.person.id,
              ...(invited?.personId === entry.person.id && {
                message: inviteText(`done.${invited.done}`),
              }),
            }}
            onStepDown={({ delegationId, delegationVersion, person, relationship }) => {
              setRevoking({
                kind: "stepDown",
                relationship,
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
      {inviting && (
        <InviteDialog
          entry={inviting}
          onClose={() => {
            setInviting(null);
          }}
          onDone={(outcome) => {
            setInviting(null);
            if (outcome === "done") afterInvitation(inviting.person.id, "created");
            else invitationProblem(outcome, inviting.person);
          }}
        />
      )}
      {revokingInvitation?.claimInvitation && (
        <RevokeInvitationDialog
          invitationId={revokingInvitation.claimInvitation.id}
          name={fullName(revokingInvitation.person)}
          onClose={() => {
            setRevokingInvitation(null);
          }}
          onDone={(outcome) => {
            setRevokingInvitation(null);
            if (outcome === "done") afterInvitation(revokingInvitation.person.id, "revoked");
            else invitationProblem(outcome, revokingInvitation.person);
          }}
        />
      )}
      {revoking && (
        <RevokeDialog
          revoking={revoking}
          onClose={() => {
            setRevoking(null);
          }}
          onDone={(outcome) => {
            setInvited(null);
            const done: Message =
              revoking.kind === "stepDown"
                ? { kind: "steppedDown", relationship: revoking.relationship }
                : { kind: "cancelled" };
            setMessage({ ...(outcome === "done" ? done : { kind: outcome }), name: revoking.name });
            setRevoking(null);
            focusMessage.current = true;
            setAttempt(attempt + 1);
          }}
        />
      )}
    </>
  );
}
