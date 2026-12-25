// The ready-made avatars (features/competitor-record.md BR-REC-007). The name is stored as
// `avatar:<name>`, without a belt: that follows the grade (belt.ts).

export const AVATAR_NAMES = ["gi", "short-hair", "ponytail", "fox", "bear"] as const;
export type AvatarName = (typeof AVATAR_NAMES)[number];

const PREFIX = "avatar:";

/** The avatar of a stored `profile_picture_key`; null for initials or anything else. */
export function avatarOf(pictureKey: string | null): AvatarName | null {
  return AVATAR_NAMES.find((name) => pictureKey === PREFIX + name) ?? null;
}

/** What `profile_picture_key` stores for the avatar. */
export function pictureKeyOf(avatar: AvatarName | null): string | null {
  return avatar && PREFIX + avatar;
}
