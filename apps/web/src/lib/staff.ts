// The staff tab's rules: who may assign which role (BR-CMP-024). The API checks them again.
import type { components } from "@judokisa/api-client";
import type { StaffRole } from "./manage";

export type StaffMember = components["schemas"]["StaffMember"];
export type StaffCandidate = components["schemas"]["StaffCandidate"];

export const STAFF_ROLES: readonly StaffRole[] = [
  "competition_manager",
  "competition_responsible",
  "judoshiai_operator",
  "video_operator",
];

export interface AssignRights {
  /** Roles the user may add and remove. */
  roles: readonly StaffRole[];
  /** May set the primary contact: only those who assign every role. */
  primary: boolean;
}

/**
 * Administrators and Commission assign any role and the primary contact; a Competition
 * Manager the other three roles of their competition (BR-CMP-024, Q7: Coordinators can't).
 */
export function assignRights(
  accountRoles: readonly string[],
  staffRoles: readonly StaffRole[],
): AssignRights {
  if (accountRoles.includes("administrator") || accountRoles.includes("commission")) {
    return { roles: STAFF_ROLES, primary: true };
  }
  if (staffRoles.includes("competition_manager")) {
    return { roles: STAFF_ROLES.filter((role) => role !== "competition_manager"), primary: false };
  }
  return { roles: [], primary: false };
}
