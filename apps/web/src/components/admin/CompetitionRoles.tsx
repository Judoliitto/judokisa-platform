// The person's roles in competitions and clubs. They are given elsewhere: here they are only read.
import { ChevronRight, Link } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import type { UserPage } from "../../lib/admin-person";
import { formatDay } from "../../lib/dates";
import { competitionStaffPath } from "../../lib/navigation";
import { AdminSection } from "./AdminSection";

export function CompetitionRoles({ page }: { page: UserPage }) {
  const t = useTranslations("admin.person.competitions");
  const roleName = useTranslations("manage.shell.roles");
  const statusName = useTranslations("manage.shell.status");
  const locale = useLocale() === "en" ? "en" : "fi";
  const { competitionRoles, representedClubs } = page;

  return (
    <AdminSection title={t("title")}>
      {competitionRoles.length + representedClubs.length === 0 ? (
        <p className="text-muted">{t("none")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {competitionRoles.map(({ role, competition }) => (
            <li key={`${competition.id}/${role}`}>
              <div className="relative flex min-h-14 items-center gap-3 py-2">
                <div className="flex min-w-0 flex-1 flex-col wrap-anywhere">
                  <span className="font-bold">
                    <Link variant="card" href={competitionStaffPath(locale, competition.id)}>
                      {competition.name}
                    </Link>
                  </span>
                  <span className="text-meta text-muted">
                    {[
                      roleName(role),
                      formatDay(competition.startsOn),
                      ...(competition.status === "published"
                        ? []
                        : [statusName(competition.status)]),
                    ].join(" · ")}
                  </span>
                </div>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
              </div>
            </li>
          ))}
          {representedClubs.map((club) => (
            <li key={club.id} className="py-2">
              <p className="font-bold">{club.name}</p>
              <p className="text-meta text-muted">{t("representative")}</p>
            </li>
          ))}
        </ul>
      )}
      {competitionRoles.length > 0 && <p className="text-meta text-muted">{t("changeThere")}</p>}
    </AdminSection>
  );
}
