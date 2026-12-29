// Asks before a role or an account's status changes, does it, and says why when the API refuses
// (features/admin.md BR-ADM-008 to BR-ADM-016). The reason for a blacklist lives only in the
// dialog, the request's body and the page: never in an address, storage or a log.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, ConfirmDialog, DialogSubject, Notice } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import {
  MAX_REASON,
  pageAfter,
  refusalOf,
  type AccountAction,
  type AccountRefusal,
  type UserAccount,
} from "../../lib/admin-account";
import { activeOf, type UserPage } from "../../lib/admin-person";
import { browserApi } from "../../lib/api";
import { useAuthorized, type AuthHeaders } from "../../lib/authorized";
import { useRefreshSession } from "../../lib/refresh-session";
import { fullName } from "../../lib/who-can-act";

export interface AccountActionProps {
  page: UserPage;
  account: UserAccount;
  today: string;
  /** The API no longer gives the person: the caller's role is gone, or the person is. */
  onLost: () => void;
  onChanged: (page: UserPage) => void;
  /** Reads what is saved now; false when that failed. */
  onReload: () => Promise<boolean>;
}

function send(headers: AuthHeaders, accountId: string, action: AccountAction, reason: string) {
  const params = { path: { accountId } };
  switch (action.kind) {
    case "grant":
      return browserApi.POST("/accounts/{accountId}/federation-roles", {
        headers,
        params,
        body: { role: action.role },
      });
    case "remove":
      return browserApi.POST("/accounts/{accountId}/federation-roles/{role}/remove", {
        headers,
        params: { path: { accountId, role: action.role } },
      });
    case "deactivate":
      return browserApi.POST("/accounts/{accountId}/deactivate", { headers, params });
    case "blacklist":
      return browserApi.POST("/accounts/{accountId}/blacklist", {
        headers,
        params,
        body: { reason },
      });
    case "reactivate":
      return browserApi.POST("/accounts/{accountId}/reactivate", { headers, params });
  }
}

export function AccountActionDialog({
  page,
  account,
  today,
  action,
  onClose,
  onDone,
  onLost,
  onChanged,
  onReload,
}: AccountActionProps & {
  action: AccountAction;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("admin.person.actions");
  const texts = useDialogTexts(page, account, action);
  const call = useAuthorized();
  const refreshSession = useRefreshSession();
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<AccountRefusal | "reasonTooLong" | null>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const name = fullName(page.person);

  useEffect(() => {
    if (refusal === null) return undefined;
    // A live Notice fills in its text a moment after it appears (design-system.md §5).
    const timer = setTimeout(() => {
      outcome.current?.scrollIntoView({ block: "nearest" });
    }, 150);
    return () => {
      clearTimeout(timer);
    };
  }, [refusal]);

  async function confirm(reason: string) {
    if (pending) return;
    if (Array.from(reason).length > MAX_REASON) {
      setRefusal("reasonTooLong");
      return;
    }
    setPending(true);
    setRefusal(null);
    try {
      const { data, error, response } = await call((headers) =>
        send(headers, account.id, action, reason),
      );
      if (data) {
        if (page.isMe) await refreshSession();
        onChanged(pageAfter(page, data, { action, reason, today }));
        onDone();
        return;
      }
      if (response.status === 403 || response.status === 404) {
        onLost();
        return;
      }
      setRefusal(refusalOf(error.code));
    } catch {
      setRefusal("other");
    }
    setPending(false);
  }

  async function reload() {
    setPending(true);
    if (await onReload()) onClose();
    else {
      setRefusal("other");
      setPending(false);
    }
  }

  const clubs = page.person.clubs.map((club) => club.name).join(", ");
  const birthYear = page.person.dateOfBirth?.slice(0, 4);
  return (
    <ConfirmDialog
      isOpen
      onOpenChange={onClose}
      closeLabel={t("close")}
      cancelLabel={t("cancel")}
      isPending={pending}
      onConfirm={(reason) => void confirm(reason)}
      {...texts.props}
    >
      <DialogSubject
        name={name}
        details={
          <>
            <p>
              {birthYear === undefined ? t("noBirthDate") : t("born", { year: birthYear })}
              {" · "}
              {clubs || t("noClub")}
            </p>
            {page.person.email && <p>{page.person.email}</p>}
          </>
        }
      />
      {texts.body}
      <div ref={outcome} className="empty:hidden">
        {refusal !== null && (
          <Notice
            tone="error"
            size="compact"
            title={t("refused.title")}
            isLive
            {...(refusal === "account_not_active" && {
              actions: (
                <Button variant="secondary" isPending={pending} onPress={() => void reload()}>
                  {t("refused.reload")}
                </Button>
              ),
            })}
          >
            {t(`refused.${refusal}`, { max: MAX_REASON })}
          </Notice>
        )}
      </div>
    </ConfirmDialog>
  );
}

const Points = ({ children }: { children: ReactNode }) => (
  <ul className="flex list-disc flex-col gap-1 pl-5">{children}</ul>
);

type Texts = Pick<
  Parameters<typeof ConfirmDialog>[0],
  "title" | "confirmLabel" | "tone" | "confirmVariant" | "typed" | "reason"
>;

function useDialogTexts(
  page: UserPage,
  account: UserAccount,
  action: AccountAction,
): { props: Texts; body: ReactNode } {
  const t = useTranslations("admin.person.actions");
  const roleName = useTranslations("admin.roles");
  const about = useTranslations("admin.person.roles.about");
  const list = new Intl.ListFormat(useLocale(), { type: "conjunction" });
  const { person } = page;
  const first = person.firstName;
  const email = person.email ?? "";

  if (action.kind === "grant" && action.role === "administrator") {
    const name = fullName(person);
    return {
      props: {
        title: t("grantAdministrator.title"),
        confirmLabel: t("grantAdministrator.confirm"),
        tone: "danger",
        confirmVariant: "primary",
        typed: {
          expected: name,
          label: t("grantAdministrator.typed"),
          hint: t("grantAdministrator.typedHint", { name }),
          matchText: t("grantAdministrator.matches"),
        },
      },
      body: (
        <>
          <Notice tone="warning" size="compact" title={t("grantAdministrator.warning")}>
            <Points>
              <li>{t("grantAdministrator.people")}</li>
              <li>{t("grantAdministrator.roles")}</li>
              <li>{t("grantAdministrator.everything")}</li>
            </Points>
          </Notice>
          <p>{t("grantAdministrator.other")}</p>
        </>
      ),
    };
  }
  if (action.kind === "grant") {
    return {
      props: {
        title: t("grant.title", { role: roleName(action.role) }),
        confirmLabel: t("grant.confirm"),
      },
      body: (
        <>
          <div>
            <p className="font-bold">{t("grant.allows")}</p>
            <p>{about(action.role)}</p>
          </div>
          <p>{t("grant.scope")}</p>
        </>
      ),
    };
  }
  if (action.kind === "remove") {
    return {
      props: {
        title: t("remove.title", { role: roleName(action.role) }),
        confirmLabel: t("remove.confirm"),
        tone: "danger",
      },
      body: (
        <Points>
          <li>{t("remove.now")}</li>
          <li>{t("remove.others")}</li>
          <li>{t("remove.again")}</li>
        </Points>
      ),
    };
  }
  if (action.kind === "reactivate") {
    const isBlacklisted = account.status === "blacklisted";
    const texts = isBlacklisted ? "unblock" : "reactivate";
    const roles = page.federationRoles.map(({ role }) => roleName(role));
    return {
      props: { title: t(`${texts}.title`), confirmLabel: t(`${texts}.confirm`) },
      body: (
        <>
          {isBlacklisted && account.blacklistReason !== null && (
            <p className="wrap-anywhere">
              {t("unblock.reason", { reason: account.blacklistReason })}
            </p>
          )}
          <Points>
            <li>{t("reactivate.signIn", { first, email })}</li>
            <li>
              {roles.length > 0
                ? t("reactivate.rightsWithRoles", { roles: list.format(roles) })
                : t("reactivate.rights")}
            </li>
            {isBlacklisted && <li>{t("unblock.kept")}</li>}
          </Points>
        </>
      ),
    };
  }

  const alone = page.childrenLeftAlone.map(fullName);
  const isBlacklist = action.kind === "blacklist";
  return {
    props: {
      title: t(`${action.kind}.title`),
      confirmLabel: t(`${action.kind}.confirm`),
      tone: "danger",
      ...(isBlacklist && {
        reason: {
          label: t("blacklist.reason"),
          hint: t("blacklist.hint", { max: MAX_REASON }),
          missingText: t("blacklist.missing"),
        },
      }),
    },
    body: (
      <>
        <Points>
          <li>{t("shutOut.signedOut", { first })}</li>
          {isBlacklist && <li>{t("blacklist.email", { email })}</li>}
          <li>{t("shutOut.data")}</li>
          <li>{t("shutOut.roles")}</li>
          {activeOf(page.actsFor, "guardian").length > 0 && (
            <li>{t("shutOut.guardian", { first })}</li>
          )}
        </Points>
        {alone.length > 0 && (
          <Notice
            tone="warning"
            size="compact"
            title={t("shutOut.alone", { names: list.format(alone), count: alone.length })}
          >
            {t("shutOut.aloneWhy", { count: alone.length })}
          </Notice>
        )}
        {!isBlacklist && <p>{t("deactivate.undo")}</p>}
      </>
    ),
  };
}
