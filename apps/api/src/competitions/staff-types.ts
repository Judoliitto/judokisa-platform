export const STAFF_ROLES = [
  "competition_manager",
  "competition_responsible",
  "judoshiai_operator",
  "video_operator",
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export interface StaffMember {
  id: string;
  accountId: string;
  name: string;
  role: StaffRole;
  isPrimaryContact: boolean;
}
