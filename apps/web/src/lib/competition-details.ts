// What a managed competition's card and "Tehtävät" need beyond the list: the user's own roles
// and, for a draft, how many publish requirements are missing.
import { browserApi } from "./api";
import type { useAuthorized } from "./authorized";
import type { ManagedSummary, StaffRole } from "./manage";

/** A few requests at a time for the details of a list. */
export const DETAIL_REQUESTS = 4;

export interface CompetitionDetails {
  roles: StaffRole[];
  missing: number;
}

export async function competitionDetails(
  call: ReturnType<typeof useAuthorized>,
  item: ManagedSummary,
  accountId: string,
): Promise<CompetitionDetails> {
  const params = { path: { competitionId: item.id } };
  const [staff, detail] = await Promise.all([
    call((headers) => browserApi.GET("/competitions/{competitionId}/staff", { headers, params })),
    item.status === "draft"
      ? call((headers) =>
          browserApi.GET("/manage/competitions/{competitionId}", { headers, params }),
        )
      : null,
  ]);
  return {
    roles: (staff.data?.items ?? [])
      .filter((member) => member.accountId === accountId)
      .map((member) => member.role),
    missing: detail?.data?.setupChecklist.length ?? 0,
  };
}
