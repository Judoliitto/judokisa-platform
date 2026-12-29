// Who can act for the person, and for whom they can act. Links and open requests are decided
// elsewhere (delegations.md): here they are only read.
import { PersonLinkRow, StatusBadge } from "@judokisa/ui";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "use-intl";
import { ageOn, type UserLink, type UserPage } from "../../lib/admin-person";
import { formatFinnishDay } from "../../lib/dates";
import { adminPersonPath } from "../../lib/navigation";
import { finnishDate } from "../../lib/profile";
import { fullName } from "../../lib/who-can-act";
import { AdminSection } from "./AdminSection";

export function PersonFamily({ page, today }: { page: UserPage; today: string }) {
  const t = useTranslations("admin.person.family");
  const types = useTranslations("whoCanAct.types");
  const locale = useLocale() === "en" ? "en" : "fi";
  const { person, delegates, actsFor, clubRepresentatives, representedClubs } = page;
  const isMinor = person.dateOfBirth === null || ageOn(person.dateOfBirth, today) < 18;

  const row = (link: UserLink) => (
    <li key={link.id}>
      <PersonLinkRow
        href={adminPersonPath(locale, link.person.id)}
        name={fullName(link.person)}
        details={
          link.status === "requested"
            ? t("requested", { date: formatFinnishDay(link.requestedAt) })
            : link.endsOn
              ? t("until", { type: types(link.type), date: finnishDate(link.endsOn) })
              : types(link.type)
        }
        {...(link.status === "requested" && {
          badge: <StatusBadge tone="warning">{t("waiting")}</StatusBadge>,
        })}
      />
    </li>
  );

  return (
    <AdminSection title={t("title")}>
      <Group
        title={t("delegates")}
        emptyText={t(isMinor ? "noGuardian" : "nobody")}
        isEmpty={delegates.length + clubRepresentatives.length === 0}
      >
        {delegates.map(row)}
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
        {actsFor.map(row)}
      </Group>
      {representedClubs.length > 0 && (
        <p className="text-meta text-muted">
          {t("representsMembers", { clubs: representedClubs.map((club) => club.name).join(", ") })}
        </p>
      )}
    </AdminSection>
  );
}

function Group({
  title,
  emptyText,
  isEmpty,
  children,
}: {
  title: string;
  emptyText: string;
  isEmpty: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h3 className="font-bold">{title}</h3>
      {isEmpty ? (
        <p className="text-muted">{emptyText}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">{children}</ul>
      )}
    </div>
  );
}
