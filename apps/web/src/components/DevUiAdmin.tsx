// The components of the administration (design-system.md §5) in the catalogue, as the screens
// of design/admin-users-mockup.html use them. People and clubs from sample-data.md; the history
// is made up.
import {
  Button,
  ChangeHistory,
  ConfirmDialog,
  DialogSubject,
  Notice,
  RoleList,
  RoleRow,
  ValueChange,
} from "@judokisa/ui";
import { useState, type ReactNode } from "react";
import { useTranslations } from "use-intl";

const KAISA = "Kaisa Nieminen";
const PETRI = "Petri Honkanen";
const SANNA = "Sanna Lehtinen";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="text-card-title font-extrabold text-navy-600 uppercase italic">{title}</h3>
      {children}
    </div>
  );
}

export function DevUiAdmin() {
  const t = useTranslations("devUi.admin");
  const [dialog, setDialog] = useState<"admin" | "blacklist" | "birth" | null>(null);
  const [granted, setGranted] = useState(true);
  const at = (date: string, time: string) => t("at", { date, time });
  const close = () => {
    setDialog(null);
  };
  const dialogProps = (name: "admin" | "blacklist" | "birth") => ({
    isOpen: dialog === name,
    onOpenChange: close,
    onConfirm: close,
    closeLabel: t("close"),
    cancelLabel: t("cancel"),
  });
  const role = (key: "administrator" | "commission" | "competition_organizer") => ({
    name: t(`roleNames.${key}`),
    description: t(`roleTexts.${key}`),
  });
  const grant = (key: "commission" | "competition_organizer") => ({
    ...role(key),
    actionLabel: t("grant"),
    actionName: t("grantName", { role: t(`roleNames.${key}`) }),
  });

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <Part title={t("roles")}>
        <RoleList>
          <RoleRow
            {...role("administrator")}
            granted={t("granted", { date: "1.9.2026" })}
            actionLabel={t("remove")}
            actionName={t("removeName", { role: t("roleNames.administrator") })}
            lockedReason={t("ownRole")}
            onAction={close}
          />
          <RoleRow
            {...role("competition_organizer")}
            {...(granted && { granted: t("granted", { date: "1.9.2026" }) })}
            actionLabel={granted ? t("remove") : t("grant")}
            actionName={t(granted ? "removeName" : "grantName", {
              role: t("roleNames.competition_organizer"),
            })}
            onAction={() => {
              setGranted((held) => !held);
            }}
          />
          <RoleRow {...grant("commission")} onAction={close} />
        </RoleList>
        <div id="dev-ui-admin-inactive">
          <Notice tone="warning" size="compact" title={t("inactive")} />
        </div>
        <RoleList>
          <RoleRow {...grant("commission")} disabledBy="dev-ui-admin-inactive" onAction={close} />
        </RoleList>
      </Part>

      <Part title={t("dialogs")}>
        <div className="flex flex-wrap gap-3">
          {(
            [
              ["admin", "grantAdmin.open"],
              ["blacklist", "blacklist.open"],
              ["birth", "birth.open"],
            ] as const
          ).map(([name, label]) => (
            <Button
              key={name}
              variant="secondary"
              onPress={() => {
                setDialog(name);
              }}
            >
              {t(label)}
            </Button>
          ))}
        </div>
        <ConfirmDialog
          {...dialogProps("admin")}
          tone="danger"
          confirmVariant="primary"
          title={t("grantAdmin.title")}
          confirmLabel={t("grantAdmin.confirm")}
          typed={{
            expected: PETRI,
            label: t("grantAdmin.typedLabel"),
            hint: t("grantAdmin.typedHint", { name: PETRI }),
            matchText: t("grantAdmin.matches"),
          }}
        >
          <DialogSubject name={PETRI} details="1968 · Helsingin Judosport" />
          <Notice tone="warning" size="compact" title={t("grantAdmin.warning")} />
          <p>{t("grantAdmin.text")}</p>
        </ConfirmDialog>
        <ConfirmDialog
          {...dialogProps("blacklist")}
          tone="danger"
          title={t("blacklist.title")}
          confirmLabel={t("blacklist.confirm")}
          reason={{
            label: t("blacklist.reason"),
            hint: t("blacklist.hint"),
            missingText: t("blacklist.missing"),
          }}
        >
          <DialogSubject name={SANNA} details="1985 · sanna.lehtinen@example.com" />
          <p>{t("blacklist.text")}</p>
        </ConfirmDialog>
        <ConfirmDialog
          {...dialogProps("birth")}
          cancelLabel={t("birth.back")}
          tone="danger"
          confirmVariant="primary"
          title={t("birth.title")}
          confirmLabel={t("birth.confirm")}
        >
          <ValueChange
            before={{ label: t("now"), value: "9.3.2009", detail: t("years", { years: 17 }) }}
            after={{ label: t("new"), value: "9.3.2008", detail: t("years", { years: 18 }) }}
          />
          <p>{t("birth.text")}</p>
        </ConfirmDialog>
      </Part>

      <Part title={t("change")}>
        <div className="max-w-phone">
          <ValueChange
            before={{ label: t("now"), value: "9.3.2009", detail: t("years", { years: 17 }) }}
            after={{ label: t("new"), value: "9.3.2008", detail: t("years", { years: 18 }) }}
          />
        </div>
      </Part>

      <Part title={t("history")}>
        <ChangeHistory
          caption={t("history")}
          labels={{
            time: t("columns.time"),
            actor: t("columns.actor"),
            what: t("columns.what"),
            before: t("columns.before"),
            after: t("columns.after"),
          }}
          emptyText={t("noHistory")}
          entries={[
            { id: "4", time: at("22.11.2026", "14.06"), actor: KAISA, what: t("viewed") },
            {
              id: "3",
              time: at("16.9.2026", "13.20"),
              actor: KAISA,
              what: t("phone"),
              values: { before: t("notStored"), after: t("notStored"), isNotStored: true },
            },
            {
              id: "2",
              time: at("14.9.2026", "10.02"),
              actor: SANNA,
              what: t("firstName"),
              values: { before: "Sana", after: "Sanna" },
            },
            {
              id: "1",
              time: at("1.9.2026", "12.15"),
              actor: SANNA,
              what: t("created"),
              values: { before: "–", after: t("active") },
            },
          ]}
        />
      </Part>
    </div>
  );
}
