// The staff tab (F8-staff, F8-staff-add, F8-staff-no-manager): the people with a role in the
// competition, by role. Those who may assign add and remove them (BR-CMP-024).
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Avatar, Button, ConfirmDialog, Notice, Plus, Skeleton, Star } from "@judokisa/ui";
import { data } from "react-router";
import { useTranslations } from "use-intl";
import { AddStaffDialog } from "../components/staff/AddStaffDialog";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import type { StaffRole } from "../lib/manage";
import { useManagedCompetition } from "../lib/managed-competition";
import { SessionContext } from "../lib/session";
import { assignRights, STAFF_ROLES, type StaffMember } from "../lib/staff";

export const handle = { manageTab: "staff" };

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

type Failure = "exists" | "unknown" | "denied" | "failed" | "gone";

export default function ManageStaff() {
  const t = useTranslations("manage.staff");
  const { competition } = useManagedCompetition();
  const account = useContext(SessionContext)?.session?.account;
  const call = useAuthorized();
  const [staff, setStaff] = useState<StaffMember[] | "failed" | null>(null);
  const [adding, setAdding] = useState<StaffRole | null>(null);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  const page = useRef<HTMLDivElement>(null);

  const load = useCallback(async (): Promise<StaffMember[]> => {
    try {
      const { data: list } = await call((headers) =>
        browserApi.GET("/competitions/{competitionId}/staff", {
          headers,
          params: { path: { competitionId: competition.id } },
        }),
      );
      setStaff(list ? list.items : "failed");
      return list ? list.items : [];
    } catch {
      setStaff("failed");
      return [];
    }
  }, [call, competition.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (staff === null) {
    return (
      <div className="mx-auto max-w-page px-4 py-8 lg:px-10">
        <Skeleton label={t("loading")} />
      </div>
    );
  }
  if (staff === "failed") {
    return (
      <div className="mx-auto flex max-w-page flex-col items-start gap-3 px-4 py-8 lg:px-10">
        <p role="alert">{t("loadFailed")}</p>
        <Button
          variant="secondary"
          onPress={() => {
            setStaff(null);
            void load();
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }

  const mine = staff.filter((member) => member.accountId === account?.accountId);
  const rights = assignRights(
    account?.roles ?? [],
    mine.map((member) => member.role),
  );
  const nobody = !staff.some((member) => member.role === "competition_manager");

  function focusSection(role: StaffRole) {
    page.current?.querySelector<HTMLElement>(`[data-role="${role}"]`)?.focus();
  }

  async function act(request: Parameters<typeof call>[0], done: string, after?: () => void) {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      const { response } = await call(request);
      if (response.ok) {
        setMessage(done);
        await load();
        after?.();
      } else if (response.status === 409) setFailure("gone");
      else if (response.status === 403 || response.status === 404) setFailure("denied");
      else setFailure("failed");
    } catch {
      setFailure("failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      ref={page}
      className="mx-auto flex max-w-page min-w-0 flex-col gap-6 px-4 py-8 hyphens-auto wrap-anywhere lg:px-10"
    >
      <div className="flex max-w-3xl min-w-0 flex-col gap-2">
        <h2 className="font-display text-section font-extrabold text-navy-600 uppercase italic">
          {t("title")}
        </h2>
        <p className="text-muted">{t("intro")}</p>
      </div>
      {nobody && (
        <div className="max-w-3xl">
          <Notice
            tone="warning"
            size="compact"
            title={t("noManager.title")}
            actions={
              rights.roles.includes("competition_manager") ? (
                <Button
                  onPress={() => {
                    setAdding("competition_manager");
                  }}
                >
                  <Plus aria-hidden="true" className="size-5" />
                  {t("noManager.add")}
                </Button>
              ) : undefined
            }
          >
            {t("noManager.text")}
          </Notice>
        </div>
      )}
      <p role="status" className="text-meta font-semibold text-success-fg">
        {message}
      </p>
      {failure && (
        <p role="alert" className="text-error-fg">
          {t(`failures.${failure}`)}
        </p>
      )}
      {STAFF_ROLES.map((role) => {
        const members = staff.filter((member) => member.role === role);
        const mayAssign = rights.roles.includes(role);
        return (
          <section
            key={role}
            data-role={role}
            tabIndex={-1}
            aria-labelledby={`staff-${role}`}
            className="flex max-w-3xl min-w-0 flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3
                id={`staff-${role}`}
                className="min-w-0 font-display text-card-title font-extrabold text-navy-600 italic"
              >
                {t(`roles.${role}`)}
              </h3>
              {mayAssign && (
                <Button
                  variant="secondary"
                  aria-label={t("addTo", { role: t(`roleOne.${role}`) })}
                  onPress={() => {
                    setAdding(role);
                  }}
                >
                  <Plus aria-hidden="true" className="size-5" />
                  {t("add")}
                </Button>
              )}
            </div>
            <p className="text-meta text-muted">{t(`roleHelp.${role}`)}</p>
            {members.length === 0 ? (
              <p className="rounded-sm bg-surface px-4 py-3">
                {t(role === "competition_manager" ? "noneManager" : "none")}
              </p>
            ) : (
              <ul aria-labelledby={`staff-${role}`} className="flex flex-col">
                {members.map((member) => (
                  <li
                    key={member.id}
                    className="flex flex-wrap items-center gap-3 border-b border-line py-3 first:border-t"
                  >
                    <Avatar name={member.name} />
                    <span className="min-w-0 flex-1 font-semibold">{member.name}</span>
                    {member.isPrimaryContact && (
                      <span className="inline-flex items-center gap-1 font-semibold text-navy-600">
                        <Star aria-hidden="true" className="size-4 fill-sky-500 text-sky-500" />
                        {t("primary")}
                      </span>
                    )}
                    {rights.primary &&
                      role === "competition_manager" &&
                      !member.isPrimaryContact && (
                        <Button
                          variant="secondary"
                          aria-label={t("makePrimaryOne", { name: member.name })}
                          isDisabled={pending}
                          onPress={() => {
                            void act(
                              (headers) =>
                                browserApi.POST("/competition-staff/{staffId}/primary-contact", {
                                  headers,
                                  params: { path: { staffId: member.id } },
                                }),
                              t("primarySet", { name: member.name }),
                            );
                          }}
                        >
                          <Star aria-hidden="true" className="size-4" />
                          {t("makePrimary")}
                        </Button>
                      )}
                    {mayAssign && (
                      <Button
                        variant="secondary"
                        aria-label={t("removeOne", {
                          name: member.name,
                          role: t(`roleOne.${role}`),
                        })}
                        onPress={() => {
                          setRemoving(member);
                        }}
                      >
                        {t("remove")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {adding && (
        <AddStaffDialog
          competitionId={competition.id}
          roles={rights.roles}
          role={adding}
          onClose={() => {
            setAdding(null);
          }}
          onAdded={(accountId, role) => {
            setAdding(null);
            setMessage("");
            void load().then((members) => {
              const name = members.find((member) => member.accountId === accountId)?.name ?? "";
              setMessage(t("added", { name, role: t(`roleOne.${role}`) }));
              // The button that opened the dialog may be gone (the no-manager warning): the
              // focus goes to the role's section, after the dialog has given it back.
              requestAnimationFrame(() => {
                focusSection(role);
              });
            });
          }}
        />
      )}
      <ConfirmDialog
        isOpen={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t("confirm.title", {
          name: removing?.name ?? "",
          role: removing ? t(`roleOne.${removing.role}`) : "",
        })}
        closeLabel={t("confirm.close")}
        cancelLabel={t("dialog.cancel")}
        confirmLabel={t("confirm.confirm")}
        tone="danger"
        isPending={pending}
        onConfirm={() => {
          const member = removing;
          if (!member) return;
          setRemoving(null);
          void act(
            (headers) =>
              browserApi.POST("/competition-staff/{staffId}/remove", {
                headers,
                params: { path: { staffId: member.id } },
              }),
            t("removed", { name: member.name, role: t(`roleOne.${member.role}`) }),
            () => {
              focusSection(member.role);
            },
          );
        }}
      >
        <p>{removing?.isPrimaryContact ? t("confirm.textPrimary") : t("confirm.text")}</p>
      </ConfirmDialog>
    </div>
  );
}
