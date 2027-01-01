// The person's login and shutting it out (features/admin.md BR-ADM-011, BR-ADM-013, BR-ADM-016).
import { useId, useRef, useState } from "react";
import { Button, Notice, ReadOnlyField, ReadOnlyNote, StatusBadge } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { RevokeInvitationDialog } from "../my-people/InviteDialogs";
import type { AccountAction, UserAccount } from "../../lib/admin-account";
import { activeOf } from "../../lib/admin-person";
import { formatFinnishDay, formatFinnishTime } from "../../lib/dates";
import { useFocusAfterDialog } from "../../lib/focus-after-dialog";
import { fullName } from "../../lib/who-can-act";
import { AccountActionDialog, type AccountActionProps } from "./AccountActionDialog";
import { AdminInviteDialog } from "./AdminInviteDialog";
import { AdminSection } from "./AdminSection";
import { LOGIN_TONES } from "./login-tones";

type Props = Omit<AccountActionProps, "account">;

export function PersonLogin(props: Props) {
  const { account } = props.page;
  return account === null ? <NoLogin {...props} /> : <Login {...props} account={account} />;
}

function NoLogin({ page, today, onChanged, onReload }: Props) {
  const t = useTranslations("admin.person.login");
  const inv = useTranslations("admin.person.login.invitation");
  const invitationText = useTranslations("invitation");
  const [dialog, setDialog] = useState<"invite" | "revoke" | null>(null);
  const [notice, setNotice] = useState<
    "created" | "renewed" | "revoked" | "changed" | "ended" | "refused" | null
  >(null);
  const [failedRead, setFailedRead] = useState(false);
  const action = useRef<HTMLDivElement>(null);
  const invitation = page.claimInvitation;
  const list = new Intl.ListFormat(useLocale(), { type: "conjunction" });
  const guardians = activeOf(page.delegates, "guardian").map((link) => fullName(link.person));
  useFocusAfterDialog(
    dialog,
    (closed) =>
      (closed === "revoke"
        ? action.current?.querySelector<HTMLButtonElement>('[data-action="revoke"]')
        : null) ??
      action.current?.querySelector("button") ??
      null,
  );

  function open(next: "invite" | "revoke") {
    setFailedRead(false);
    setNotice(null);
    setDialog(next);
  }

  return (
    <AdminSection title={t("title")}>
      {notice && (
        <Notice
          tone={
            notice === "changed" || notice === "ended" || notice === "refused" ? "warning" : "info"
          }
          size="compact"
          title={
            notice === "created" || notice === "renewed" || notice === "revoked"
              ? invitationText(`done.${notice}`)
              : inv(notice)
          }
          isLive
        />
      )}
      <div className="flex flex-col gap-1">
        <p className="font-bold">{t("none.title")}</p>
        <p className="text-muted">
          {[
            t("none.text", { first: page.person.firstName }),
            ...(guardians.length > 0
              ? [t("none.guardians", { names: list.format(guardians), count: guardians.length })]
              : []),
            t("none.roles"),
          ].join(" ")}
        </p>
      </div>
      {invitation && (
        <>
          <div className="flex">
            <StatusBadge tone="warning">{inv("pending")}</StatusBadge>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <ReadOnlyField
              label={inv("created")}
              emptyText=""
              value={formatFinnishDay(invitation.createdAt)}
            />
            <ReadOnlyField
              label={inv("expires")}
              emptyText=""
              value={formatFinnishDay(invitation.expiresAt)}
            />
          </div>
        </>
      )}
      <div ref={action} className="flex flex-wrap gap-2">
        <Button
          onPress={() => {
            open("invite");
          }}
        >
          {invitationText(invitation ? "renew" : "invite")}
        </Button>
        {invitation && (
          <Button
            data-action="revoke"
            variant="secondary"
            onPress={() => {
              open("revoke");
            }}
          >
            {invitationText("revoke")}
          </Button>
        )}
      </div>
      <p className="text-meta text-muted">{inv(invitation ? "hiddenAddress" : "inviteHint")}</p>
      {failedRead && (
        <Notice
          tone="error"
          size="compact"
          title={inv("reloadFailed")}
          isLive
          actions={
            <Button
              variant="secondary"
              onPress={() => {
                void onReload().then((read) => {
                  setFailedRead(!read);
                });
              }}
            >
              {inv("refresh")}
            </Button>
          }
        />
      )}
      {dialog === "invite" && (
        <AdminInviteDialog
          page={page}
          today={today}
          onClose={() => {
            setDialog(null);
          }}
          onCreated={(next) => {
            setNotice(invitation ? "renewed" : "created");
            onChanged({ ...page, claimInvitation: next });
            setDialog(null);
          }}
          onRefresh={async (outcome) => {
            if (!(await onReload())) return false;
            setNotice(outcome);
            setDialog(null);
            return true;
          }}
        />
      )}
      {dialog === "revoke" && invitation && (
        <RevokeInvitationDialog
          invitationId={invitation.id}
          name={fullName(page.person)}
          onClose={() => {
            setDialog(null);
          }}
          onDone={(outcome) => {
            if (outcome === "done") {
              onChanged({ ...page, claimInvitation: null });
              setNotice("revoked");
            } else {
              setNotice(outcome);
              void onReload().then((read) => {
                setFailedRead(!read);
              });
            }
            setDialog(null);
          }}
        />
      )}
    </AdminSection>
  );
}

type StatusAction = "deactivate" | "blacklist" | "reactivate";
type Done = "deactivated" | "blacklisted" | "reactivated" | "unblocked";

function Login(props: Props & { account: UserAccount }) {
  const { page, account } = props;
  const t = useTranslations("admin.person.login");
  const status = useTranslations("admin.loginStatus");
  const locale = useLocale() === "en" ? "en" : "fi";
  const ownId = useId();
  const [asked, setAsked] = useState<StatusAction | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const actions = useRef<HTMLUListElement>(null);

  useFocusAfterDialog(asked, (kind) => {
    const list = actions.current;
    return (
      list?.querySelector<HTMLElement>(`[data-action="${kind}"] button`) ??
      list?.querySelector("button") ??
      null
    );
  });

  const since = account.deactivatedAt ?? account.blacklistedAt;
  const isBlacklisted = account.status === "blacklisted";
  const offered: StatusAction[] =
    account.status === "active"
      ? ["deactivate", "blacklist"]
      : isBlacklisted
        ? ["reactivate"]
        : ["reactivate", "blacklist"];
  const textOf = (kind: StatusAction) =>
    kind === "reactivate" && isBlacklisted ? "unblock" : kind;
  const action: AccountAction | null = asked && { kind: asked };

  return (
    <AdminSection title={t("title")}>
      {done !== null && <Notice tone="info" size="compact" title={t(`done.${done}`)} isLive />}
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-x-6">
        <ReadOnlyField
          label={t("status")}
          emptyText=""
          value={
            <span className="flex flex-wrap items-center gap-x-3">
              <StatusBadge tone={LOGIN_TONES[account.status]}>{status(account.status)}</StatusBadge>
              {since !== null && (
                <span className="text-meta text-muted">
                  {t("since", { date: formatFinnishDay(since) })}
                </span>
              )}
            </span>
          }
        />
        <ReadOnlyField
          label={t("lastSignIn")}
          emptyText={t("neverSeen")}
          value={
            account.lastSignInAt &&
            t("at", {
              date: formatFinnishDay(account.lastSignInAt),
              time: formatFinnishTime(account.lastSignInAt, locale),
            })
          }
        />
      </div>
      {isBlacklisted && (
        <ReadOnlyField
          label={t("reason")}
          value={account.blacklistReason}
          emptyText={t("noReason")}
        />
      )}
      {page.isMe && (
        <div id={ownId}>
          <ReadOnlyNote>{t("own")}</ReadOnlyNote>
        </div>
      )}
      <ul ref={actions} className="flex flex-col divide-y divide-line border-y border-line">
        {offered.map((kind) => (
          <li key={kind} data-action={kind} className="flex flex-col items-start gap-2 py-3">
            <Button
              variant={kind === "reactivate" ? "primary" : "secondary"}
              isDisabled={page.isMe}
              {...(page.isMe && { "aria-describedby": ownId })}
              onPress={() => {
                setDone(null);
                setAsked(kind);
              }}
            >
              {t(`actions.${textOf(kind)}.label`)}
            </Button>
            <p className="text-meta text-muted">{t(`actions.${textOf(kind)}.text`)}</p>
          </li>
        ))}
      </ul>
      {action && asked && (
        <AccountActionDialog
          {...props}
          action={action}
          onClose={() => {
            setAsked(null);
          }}
          onDone={() => {
            setAsked(null);
            setDone(
              asked === "deactivate"
                ? "deactivated"
                : asked === "blacklist"
                  ? "blacklisted"
                  : isBlacklisted
                    ? "unblocked"
                    : "reactivated",
            );
          }}
        />
      )}
    </AdminSection>
  );
}
