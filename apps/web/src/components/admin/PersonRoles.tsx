// The federation roles of an account (features/admin.md BR-ADM-008 to BR-ADM-011, BR-ADM-015).
// Drawn only for a person with a login: PersonLogin says that a role needs one.
import { useId, useRef, useState } from "react";
import { Notice, RoleList, RoleRow } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { FEDERATION_ROLES, type FederationRole } from "../../lib/admin-users";
import { formatFinnishDay } from "../../lib/dates";
import { useFocusAfterDialog } from "../../lib/focus-after-dialog";
import { AccountActionDialog, type AccountActionProps } from "./AccountActionDialog";
import { AdminSection } from "./AdminSection";

interface RoleAction {
  kind: "grant" | "remove";
  role: FederationRole;
}

export function PersonRoles(props: AccountActionProps) {
  const { page, account } = props;
  const t = useTranslations("admin.person.roles");
  const roleName = useTranslations("admin.roles");
  const shutOutId = useId();
  const [asked, setAsked] = useState<RoleAction | null>(null);
  const [done, setDone] = useState<RoleAction | null>(null);
  const isShutOut = account.status !== "active";
  const list = useRef<HTMLDivElement>(null);
  const shutOut = useRef<HTMLDivElement>(null);

  // One row and one button for each role, in this order. When the account turned out to be shut
  // out, the button is disabled and the notice says why.
  useFocusAfterDialog(asked, ({ role }) => {
    const button = list.current?.querySelectorAll("button")[FEDERATION_ROLES.indexOf(role)];
    return button && !button.disabled ? button : shutOut.current;
  });

  return (
    <AdminSection title={t("title")}>
      <p className="text-meta text-muted">{t("lead")}</p>
      {done && (
        <Notice
          key={`${done.kind}/${done.role}`}
          tone="info"
          size="compact"
          title={t(`done.${done.kind}`, { role: roleName(done.role) })}
          isLive
        />
      )}
      {isShutOut && (
        <div id={shutOutId} ref={shutOut} tabIndex={-1}>
          <Notice tone="warning" size="compact" title={t("shutOut.title")}>
            {t("shutOut.text")}
          </Notice>
        </div>
      )}
      <div ref={list}>
        <RoleList>
          {FEDERATION_ROLES.map((role) => {
            const held = page.federationRoles.find((each) => each.role === role);
            const kind = held ? "remove" : "grant";
            return (
              <RoleRow
                key={role}
                name={roleName(role)}
                description={t(`about.${role}`)}
                granted={
                  held &&
                  (held.grantedAt === null
                    ? t("granted")
                    : t("grantedOn", { date: formatFinnishDay(held.grantedAt) }))
                }
                actionLabel={t(`${kind}.label`)}
                actionName={t(`${kind}.name`, { role: roleName(role) })}
                onAction={() => {
                  setDone(null);
                  setAsked({ kind, role });
                }}
                lockedReason={held && page.isMe && role === "administrator" ? t("own") : undefined}
                disabledBy={!held && isShutOut ? shutOutId : undefined}
              />
            );
          })}
        </RoleList>
      </div>
      {asked && (
        <AccountActionDialog
          {...props}
          action={asked}
          onClose={() => {
            setAsked(null);
          }}
          onDone={() => {
            setDone(asked);
            setAsked(null);
          }}
        />
      )}
    </AdminSection>
  );
}
