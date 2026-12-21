// Which parts of a competition the signed-in user may edit, to show the others read-only
// (BR-CMP-014). The API checks the permission of every edit itself.
import { useContext, useEffect, useState } from "react";
import { browserApi } from "./api";
import { useAuthorized } from "./authorized";
import { mayCreate, type StaffRole } from "./manage";
import { SessionContext } from "./session";

export interface EditRights {
  settings: boolean;
  logistics: boolean;
  video: boolean;
  /** May change the level to or from KV (BR-CMP-007). */
  kv: boolean;
}

export function editRights(
  accountRoles: readonly string[],
  staffRoles: readonly StaffRole[],
): EditRights {
  const settings =
    accountRoles.includes("administrator") || staffRoles.includes("competition_manager");
  return {
    settings,
    logistics: settings || staffRoles.includes("competition_responsible"),
    // video.manage is the Video Operator's and the Administrator's alone.
    video: accountRoles.includes("administrator") || staffRoles.includes("video_operator"),
    kv: mayCreate(accountRoles).kv,
  };
}

/** null while the user's places on the competition's staff are being read. */
export function useEditRights(competitionId: string): EditRights | null {
  const account = useContext(SessionContext)?.session?.account;
  const call = useAuthorized();
  const [roles, setRoles] = useState<StaffRole[] | null>(null);
  const accountId = account?.accountId;

  useEffect(() => {
    let active = true;
    void call((headers) =>
      browserApi.GET("/competitions/{competitionId}/staff", {
        headers,
        params: { path: { competitionId } },
      }),
    )
      .then(({ data }) =>
        (data?.items ?? [])
          .filter((member) => member.accountId === accountId)
          .map((member) => member.role),
      )
      .catch((): StaffRole[] => [])
      .then((mine) => {
        if (active) setRoles(mine);
      });
    return () => {
      active = false;
    };
  }, [accountId, call, competitionId]);

  return roles && account ? editRights(account.roles, roles) : null;
}
