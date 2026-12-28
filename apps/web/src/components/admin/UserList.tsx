// The people a search found (BR-ADM-003: name, birth year, club, login and federation roles,
// nothing else). A table on the web, a list below it.
import { useEffect, useRef } from "react";
import { ChevronRight, Link, StatusBadge, Table, type StatusTone } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import type { LoginStatus, UserSearchResult } from "../../lib/admin-users";
import { adminPersonPath } from "../../lib/navigation";

const TONES: Record<LoginStatus, StatusTone> = {
  active: "success",
  deactivated: "warning",
  blacklisted: "error",
  none: "neutral",
};

export function UserList({
  people,
  focused,
}: {
  people: readonly UserSearchResult[];
  /** The person whose link takes the focus: the first of those just added. */
  focused: string | null;
}) {
  const t = useTranslations("admin.users");
  const roleName = useTranslations("admin.roles");
  const status = useTranslations("admin.loginStatus");
  const locale = useLocale() === "en" ? "en" : "fi";
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focused) return;
    // The person is in the table and in the list; only one of the two is shown.
    const rows = list.current?.querySelectorAll<HTMLElement>(`[data-person="${focused}"]`);
    [...(rows ?? [])]
      .find((row) => row.offsetParent !== null)
      ?.querySelector("a")
      ?.focus();
  }, [focused]);

  return (
    <div ref={list} className="min-w-0">
      <Table
        caption={t("results")}
        from="lg"
        columns={[
          { key: "name", header: t("columns.name"), isRowHeader: true },
          { key: "birthYear", header: t("columns.birthYear") },
          { key: "club", header: t("columns.club") },
          { key: "login", header: t("columns.login") },
          { key: "roles", header: t("columns.roles") },
        ]}
        rows={people.map((person) => {
          const href = adminPersonPath(locale, person.personId);
          const roles = person.federationRoles.map((role) => roleName(role)).join(", ");
          const badge = (
            <StatusBadge tone={TONES[person.loginStatus]}>{status(person.loginStatus)}</StatusBadge>
          );
          return {
            id: person.personId,
            cells: {
              name: (
                <span data-person={person.personId}>
                  <Link href={href}>{person.name}</Link>
                </span>
              ),
              birthYear: person.birthYear ?? <span className="text-muted">{t("missing")}</span>,
              club: person.clubName ?? <span className="text-muted">{t("noClub")}</span>,
              login: badge,
              roles: roles || <span className="text-muted">–</span>,
            },
            phone: (
              <div className="relative flex items-center gap-3">
                <div className="flex min-w-0 flex-1 flex-col items-start wrap-anywhere">
                  <span
                    data-person={person.personId}
                    className="font-display text-athlete font-bold text-navy-600"
                  >
                    <Link variant="card" href={href}>
                      {person.name}
                    </Link>
                  </span>
                  <span className="text-meta text-muted">
                    {person.birthYear === null
                      ? t("noBirthYear")
                      : t("born", { year: String(person.birthYear) })}
                    {" · "}
                    {person.clubName ?? t("noClubShort")}
                  </span>
                  {badge}
                  {roles && <span className="text-meta font-bold text-muted">{roles}</span>}
                </div>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-navy-600" />
              </div>
            ),
          };
        })}
      />
    </div>
  );
}
