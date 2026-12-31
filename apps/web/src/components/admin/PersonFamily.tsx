// Who can act for the person, and for whom they can act. Administrators may remove active guardians.
import { Button, Link, Notice, PersonLinkRow, ReadOnlyNote, StatusBadge } from "@judokisa/ui";
import { useId, useRef, useState, type ReactNode, type Ref } from "react";
import { useLocale, useTranslations } from "use-intl";
import { ageOn, type UserLink, type UserPage } from "../../lib/admin-person";
import { formatFinnishDay } from "../../lib/dates";
import { useFocusAfterDialog } from "../../lib/focus-after-dialog";
import type { RevokeOutcome } from "../../lib/my-people";
import { adminPersonPath, adminRequestsPath } from "../../lib/navigation";
import { finnishDate } from "../../lib/profile";
import { fullName } from "../../lib/who-can-act";
import { AdminSection } from "./AdminSection";
import { RemoveGuardianDialog } from "./RemoveGuardianDialog";

export function PersonFamily({
  page,
  today,
  viewerId,
  onReload,
}: {
  page: UserPage;
  today: string;
  viewerId: string;
  onReload: () => Promise<boolean>;
}) {
  const t = useTranslations("admin.person.family");
  const types = useTranslations("whoCanAct.types");
  const locale = useLocale() === "en" ? "en" : "fi";
  const { person, delegates, actsFor, clubRepresentatives, representedClubs } = page;
  const isMinor = person.dateOfBirth === null || ageOn(person.dateOfBirth, today) < 18;
  const [selected, setSelected] = useState<(UserLink & { version: string }) | null>(null);
  const [outcome, setOutcome] = useState<Exclude<RevokeOutcome, "failed"> | null>(null);
  const [reloadFailed, setReloadFailed] = useState(false);
  const [reloading, setReloading] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const removalId = useId();
  useFocusAfterDialog(
    selected,
    ({ id }) => document.getElementById(removalId + id) ?? heading.current,
  );

  async function refresh() {
    setReloading(true);
    setReloadFailed(!(await onReload()));
    setReloading(false);
  }

  const hasRestrictedGuardian = delegates.some(
    (link) => link.type === "guardian" && link.status === "active" && link.canRemove === false,
  );
  const isOwnGuardian = delegates.some(
    (link) => link.type === "guardian" && link.status === "active" && link.person.id === viewerId,
  );

  const row = (link: UserLink, incoming = false) => (
    <li key={link.id}>
      <PersonLinkRow
        href={adminPersonPath(locale, link.person.id)}
        name={fullName(link.person)}
        details={
          link.status === "requested"
            ? link.pendingRequest
              ? t("requestedUntil", {
                  date: formatFinnishDay(link.requestedAt),
                  expiry: formatFinnishDay(link.pendingRequest.expiresAt),
                })
              : t("requested", { date: formatFinnishDay(link.requestedAt) })
            : link.endsOn
              ? t("until", { type: types(link.type), date: finnishDate(link.endsOn) })
              : types(link.type)
        }
        {...(link.status === "requested" && {
          badge: <StatusBadge tone="warning">{t("waiting")}</StatusBadge>,
        })}
      />
      {incoming && link.canRemove && link.version && !reloadFailed && (
        <div className="flex justify-end pb-2">
          <Button
            id={removalId + link.id}
            variant="secondary"
            aria-label={t("remove.label", { guardian: fullName(link.person) })}
            onPress={() => {
              if (link.version) setSelected({ ...link, version: link.version });
            }}
          >
            {t("remove.action")}
          </Button>
        </div>
      )}
      {link.pendingRequest && (
        <div className="pb-2 text-meta text-muted">
          <p>
            {t(`approver.${link.pendingRequest.approver}`, {
              child: fullName(incoming ? person : link.person),
            })}
          </p>
          {link.pendingRequest.approver === "administrator" && (
            <Link href={adminRequestsPath(locale)} variant="action">
              {t("openRequests")}
            </Link>
          )}
        </div>
      )}
    </li>
  );

  return (
    <AdminSection title={t("title")}>
      {outcome && (
        <Notice
          tone={outcome === "done" ? "info" : "warning"}
          size="compact"
          title={t(`remove.outcome.${outcome}`)}
          isLive
        />
      )}
      {reloadFailed && (
        <Notice
          tone="error"
          size="compact"
          title={t("remove.reloadFailed")}
          isLive
          actions={
            <Button variant="secondary" isPending={reloading} onPress={() => void refresh()}>
              {t("remove.retry")}
            </Button>
          }
        />
      )}
      <Group
        title={t("delegates")}
        headingRef={heading}
        emptyText={t(isMinor ? "noGuardian" : "nobody")}
        isEmpty={delegates.length + clubRepresentatives.length === 0}
      >
        {delegates.map((link) => row(link, true))}
        {hasRestrictedGuardian && (
          <li className="py-2">
            <ReadOnlyNote>
              {t(page.isMe ? "remove.ownRecord" : "remove.familyConflict")}
              {isOwnGuardian && <> {t("remove.ownLink")}</>}
            </ReadOnlyNote>
          </li>
        )}
        {clubRepresentatives.map((representative) => (
          <li key={`${representative.club.id}/${representative.person.id}`}>
            <PersonLinkRow
              href={adminPersonPath(locale, representative.person.id)}
              name={fullName(representative.person)}
              details={t("representative", { club: representative.club.name })}
            />
          </li>
        ))}
      </Group>
      <Group title={t("actsFor")} emptyText={t("nobodyOwn")} isEmpty={actsFor.length === 0}>
        {actsFor.map((link) => row(link))}
      </Group>
      {representedClubs.length > 0 && (
        <p className="text-meta text-muted">
          {t("representsMembers", { clubs: representedClubs.map((club) => club.name).join(", ") })}
        </p>
      )}
      {selected && (
        <RemoveGuardianDialog
          page={page}
          guardian={selected}
          onClose={() => {
            setSelected(null);
          }}
          onChanged={async (result) => {
            await refresh();
            setOutcome(result);
            setSelected(null);
          }}
        />
      )}
    </AdminSection>
  );
}

function Group({
  title,
  emptyText,
  isEmpty,
  headingRef,
  children,
}: {
  title: string;
  emptyText: string;
  isEmpty: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h3 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="font-bold">
        {title}
      </h3>
      {isEmpty ? (
        <p className="text-muted">{emptyText}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">{children}</ul>
      )}
    </div>
  );
}
