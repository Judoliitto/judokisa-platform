// The ready-made avatars (features/competitor-record.md BR-REC-007, BR-REC-022). The name is
// stored as `avatar:<name>`. The belt is never stored or accepted: it follows the grade.

export const AVATAR_NAMES = ["gi", "short-hair", "ponytail", "fox", "bear"] as const;
export type AvatarName = (typeof AVATAR_NAMES)[number];

export type BeltColour = "white" | "yellow" | "orange" | "green" | "blue" | "brown" | "black";

const PREFIX = "avatar:";

/** The avatar of a stored `profile_picture_key`; null for initials or anything else. */
export function avatarOf(pictureKey: string | null): AvatarName | null {
  return AVATAR_NAMES.find((name) => pictureKey === PREFIX + name) ?? null;
}

/** What `profile_picture_key` stores for the avatar. */
export function pictureKeyOf(avatar: AvatarName | null): string | null {
  return avatar && PREFIX + avatar;
}

const KYU_BELTS: Readonly<Record<string, BeltColour>> = {
  kyu6: "white",
  kyu5: "yellow",
  kyu4: "orange",
  kyu3: "green",
  kyu2: "blue",
  kyu1: "brown",
};

/** The belt colour of a grade (BR-REC-022); white without one. */
export function beltOf(judoGrade: string | null): BeltColour {
  if (judoGrade?.startsWith("dan")) return "black";
  return KYU_BELTS[judoGrade ?? ""] ?? "white";
}
