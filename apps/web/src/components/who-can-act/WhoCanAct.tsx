// The content of "Who can act for me": the requests to decide, then everyone who can act for the
// person, blocked clubs and what is pending (BR-ID-047), and one line for the kinds there are none
// of. Names only. A link is ended in My people.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActingFor,
  Button,
  ConfirmDialog,
  Notice,
  PeopleRow,
  PeopleSection,
  Skeleton,
  StatusBadge,
} from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { RevokeInvitationDialog } from "../my-people/InviteDialogs";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { formatFinnishDay } from "../../lib/dates";
import {
  decisionFailure,
  emptyKinds,
  fullName,
  nothingSentence,
  splitRequests,
  type Decision,
  type DecisionFailure,
  type PersonDelegations,
  type RequestToDecide,
} from "../../lib/who-can-act";

interface Lists {
  list: PersonDelegations;
  toDecide: readonly RequestToDecide[];
}

type Result = "approved" | "rejected" | "invitationRevoked" | "invitationEnded" | DecisionFailure;

export function WhoCanAct({ personId, isOwn }: { personId: string; isOwn: boolean }) {
  const t = useTranslations("whoCanAct");
  const nothingText = useTranslations("whoCanAct.nothing");
  const call = useAuthorized();
  const [state, setState] = useState<Lists | "failed" | "missing" | null>(null);
  const [approving, setApproving] = useState<Decision | null>(null);
  const [revokingInvitation, setRevokingInvitation] = useState<string | null>(null);
  const inviteText = useTranslations("invitation");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, setPending] = useState(false);
  const message = useRef<HTMLDivElement>(null);

  const read = useCallback(async (): Promise<Lists | "failed" | "missing"> => {
    try {
      const [person, mine] = await Promise.all([
        call((headers) =>
          browserApi.GET("/persons/{personId}/delegations", {
            headers,
            params: { path: { personId } },
          }),
        ),
        // The viewer's own page also has the requests about their children.
        isOwn ? call((headers) => browserApi.GET("/me/delegation-requests", { headers })) : null,
      ]);
      // An address that isn't an ID and a person the viewer may not see look the same.
      if (person.response.status === 404 || person.response.status === 400) return "missing";
      if (!person.data || (mine && !mine.data)) return "failed";
      return { list: person.data, toDecide: mine?.data.items ?? [] };
    } catch {
      return "failed";
    }
  }, [call, personId, isOwn]);

  useEffect(() => {
    let active = true;
    void read().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [read]);

  // The row or the dialog's button that had the focus is gone: the outcome takes it, after the
  // dialog has given it back.
  useEffect(() => {
    if (result === null || pending) return;
    const frame = requestAnimationFrame(() => message.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [result, pending]);

  if (state === null) return <Skeleton label={t("loading")} />;
  if (state === "missing")
    return <Notice tone="error" size="compact" title={t("notFound")} isLive />;
  if (state === "failed") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{t("loadFailed")}</p>
        <Button
          variant="secondary"
          onPress={() => {
            setState(null);
            void read().then(setState);
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }

  async function decide(decision: Decision, verb: "approve" | "reject") {
    if (pending) return;
    setPending(true);
    setResult(null);
    let outcome: Result;
    try {
      const { response, error } = await call((headers) =>
        browserApi.POST(`/delegations/{delegationId}/${verb}`, {
          headers,
          params: {
            path: { delegationId: decision.id },
            header: { "If-Match": decision.version },
          },
        }),
      );
      outcome = response.ok
        ? verb === "approve"
          ? "approved"
          : "rejected"
        : decisionFailure(response.status, error?.code);
    } catch {
      outcome = "failed";
    }
    if (outcome !== "failed") {
      const next = await read();
      // A passing failure keeps what is on the screen.
      if (next !== "failed") setState(next);
    }
    setApproving(null);
    setResult(outcome);
    setPending(false);
  }

  const { list, toDecide } = state;
  const { decisions, waiting } = splitRequests(list, toDecide);
  const invitation = list.claimInvitation;
  const readOnly = list.managedByGuardian;
  const ofType = (type: "guardian" | "coach" | "trusted_helper") =>
    list.delegates
      .filter((delegate) => delegate.type === type)
      .map((delegate) => (
        <PeopleRow
          key={delegate.id}
          avatar
          name={fullName(delegate.name)}
          {...(delegate.isMe && { details: t("you") })}
          badge={
            <StatusBadge tone="success" variant="chip">
              {t(`types.${delegate.type}`)}
            </StatusBadge>
          }
          // Under 13 the notice at the top says it for the whole page.
          {...(!readOnly &&
            delegate.noActionReason === "administrator_only" && {
              explanation: t("administratorOnly"),
            })}
        />
      ));
  const guardians = ofType("guardian");
  const coaches = ofType("coach");
  const helpers = ofType("trusted_helper");
  const nothing = nothingSentence(nothingText, emptyKinds(list, toDecide), list.isMe);
  const succeeded =
    result === "approved" || result === "rejected" || result === "invitationRevoked";

  return (
    <div className="flex flex-col gap-5">
      {!list.isMe && <ActingFor label={t("person")} name={fullName(list.person)} />}
      {/* Out of the layout while it says nothing; the live region stays in the page. */}
      <div ref={message} tabIndex={-1} className={result === null ? "sr-only" : undefined}>
        <p role="status" className="font-semibold text-success-fg">
          {succeeded ? t(`results.${result}`) : ""}
        </p>
        {result !== null && !succeeded && (
          <p role="alert" className="text-error-fg">
            {t(`results.${result}`)}
          </p>
        )}
      </div>
      {readOnly ? (
        <Notice tone="info" size="compact" title={t("under13.title")}>
          {t("under13.text")}
        </Notice>
      ) : (
        <p className="text-muted">{t(list.isMe ? "intro" : "introOther")}</p>
      )}
      {decisions.length > 0 && (
        <PeopleSection title={t("decide.title")} emptyText="">
          {decisions.map((decision) => (
            <PeopleRow
              key={decision.id}
              avatar
              attention
              name={decision.requester}
              details={
                decision.isAboutMe
                  ? t("decide.asksMine", { date: formatFinnishDay(decision.requestedAt) })
                  : t("decide.asksChild", {
                      name: decision.subject,
                      date: formatFinnishDay(decision.requestedAt),
                    })
              }
              badge={
                <StatusBadge tone="warning" variant="chip">
                  {t("decide.awaitsYou")}
                </StatusBadge>
              }
              actions={
                <>
                  <Button
                    aria-label={t("decide.approveOne", { name: decision.requester })}
                    isDisabled={pending}
                    onPress={() => {
                      setResult(null);
                      setApproving(decision);
                    }}
                  >
                    {t("decide.approve")}
                  </Button>
                  <Button
                    variant="danger-outline"
                    aria-label={t("decide.rejectOne", { name: decision.requester })}
                    isDisabled={pending}
                    onPress={() => {
                      void decide(decision, "reject");
                    }}
                  >
                    {t("decide.reject")}
                  </Button>
                </>
              }
            >
              {t(decision.isAboutMe ? "decide.mayMine" : "decide.mayChild")}
            </PeopleRow>
          ))}
        </PeopleSection>
      )}
      {/* Only what has something in it; the line at the end names the rest (#543). */}
      {guardians.length > 0 && (
        <PeopleSection title={t("guardians.title")} emptyText="">
          {guardians}
        </PeopleSection>
      )}
      {coaches.length > 0 && (
        <PeopleSection title={t("coaches.title")} emptyText="">
          {coaches}
        </PeopleSection>
      )}
      {helpers.length > 0 && (
        <PeopleSection title={t("helpers.title")} emptyText="">
          {helpers}
        </PeopleSection>
      )}
      {list.clubs.length > 0 && (
        <PeopleSection title={t("representatives.title")} emptyText="">
          {list.clubs.map(({ club, representatives }) => (
            <PeopleRow
              key={club.id}
              name={club.name}
              {...(representatives.length > 0
                ? { details: representatives.map(fullName).join(", ") }
                : {
                    badge: (
                      <span className="text-meta text-muted">{t("representatives.none")}</span>
                    ),
                  })}
            />
          ))}
        </PeopleSection>
      )}
      {list.blockedClubs.length > 0 && (
        <PeopleSection title={t("blocked.title")} emptyText="">
          {list.blockedClubs.map((club) => (
            <PeopleRow key={club.id} name={club.name} />
          ))}
        </PeopleSection>
      )}
      {(waiting.length > 0 || invitation) && (
        <PeopleSection title={t("pending.title")} emptyText="">
          {waiting.map((request) => (
            <PeopleRow
              key={request.id}
              avatar
              name={fullName(request.requester)}
              details={t("pending.request", { date: formatFinnishDay(request.requestedAt) })}
              badge={
                <StatusBadge tone="warning" variant="chip">
                  {t("pending.badge")}
                </StatusBadge>
              }
            />
          ))}
          {invitation && (
            <PeopleRow
              name={t("pending.invitation")}
              details={t("pending.until", { date: formatFinnishDay(invitation.expiresAt) })}
              badge={
                <StatusBadge tone="warning" variant="chip">
                  {t("pending.badge")}
                </StatusBadge>
              }
              {...(invitation.actions.includes("revoke") && {
                actions: (
                  <Button
                    variant="danger-outline"
                    aria-label={`${inviteText("revoke")}: ${fullName(list.person)}`}
                    onPress={() => {
                      setResult(null);
                      setRevokingInvitation(invitation.id);
                    }}
                  >
                    {inviteText("revoke")}
                  </Button>
                ),
              })}
            />
          )}
        </PeopleSection>
      )}
      {nothing !== null && <p className="text-muted">{nothing}</p>}
      {revokingInvitation && (
        <RevokeInvitationDialog
          invitationId={revokingInvitation}
          name={fullName(list.person)}
          onClose={() => {
            setRevokingInvitation(null);
          }}
          onDone={(outcome) => {
            setRevokingInvitation(null);
            void read().then((next) => {
              if (next !== "failed") setState(next);
              setResult(outcome === "done" ? "invitationRevoked" : "invitationEnded");
            });
          }}
        />
      )}
      <ConfirmDialog
        isOpen={approving !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setApproving(null);
        }}
        title={t("confirm.title", { name: approving?.requester ?? "" })}
        closeLabel={t("confirm.close")}
        cancelLabel={t("confirm.cancel")}
        confirmLabel={t("confirm.confirm")}
        isPending={pending}
        onConfirm={() => {
          if (approving) void decide(approving, "approve");
        }}
      >
        {approving?.isAboutMe ? (
          <>
            <p>{t("confirm.mine.may", { name: approving.requester })}</p>
            <p className="font-bold">{t("confirm.mine.stays")}</p>
          </>
        ) : (
          <>
            <p>
              {t("confirm.child.may", {
                name: approving?.requester ?? "",
                child: approving?.subject ?? "",
              })}
            </p>
            <p className="font-bold">{t("confirm.child.stays")}</p>
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}
