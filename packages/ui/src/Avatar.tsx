import { AvatarPicture, type AvatarName, type BeltColour } from "./AvatarPicture.tsx";
import { cx } from "./classes.ts";

export interface AvatarProps {
  /** The person's name; its first letters are shown when there is no picture. */
  name: string;
  /** The picture's address, on our own origin (BR-UI-006). */
  src?: string;
  /**
   * The ready-made avatar the person chose (BR-REC-007), as the API gives it. Without it, or a
   * picture, the initials are shown.
   */
  avatar?: AvatarName | null;
  /** The belt of the person's grade, as the API gives it (BR-REC-022); white without one. */
  avatarBelt?: BeltColour | null;
  /**
   * sm (40 px) in the header; md (44 px) in lists; lg (56 px) among the avatars to choose
   * from; xl (72 px) beside the name on a person's page.
   */
  size?: "sm" | "md" | "lg" | "xl";
  /** tint: on white. solid: navy, on a person's card and row. on-navy: white, in the header. */
  tone?: "tint" | "solid" | "on-navy";
  /**
   * The accessible name, when the avatar stands alone. Without it the avatar is decorative:
   * the name is in the text beside it.
   */
  label?: string;
}

const TONES = {
  tint: "bg-sky-50 text-navy-600",
  solid: "bg-navy-600 text-on-navy",
  "on-navy": "bg-bg text-navy-600",
};

const SIZES = {
  sm: "size-10 text-meta",
  md: "size-11 text-meta",
  lg: "size-14 text-tab",
  xl: "size-18 text-card-title",
};

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : [words[0]];
  return letters
    .map((word) => Array.from(word ?? "")[0] ?? "")
    .join("")
    .toLocaleUpperCase("fi");
}

/** A person as a circle: their picture, ready-made avatar or initials (design-system.md §5). */
export function Avatar({
  name,
  src,
  avatar,
  avatarBelt,
  size = "md",
  tone = "tint",
  label,
}: AvatarProps) {
  return (
    <span
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cx(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold",
        SIZES[size],
        TONES[tone],
      )}
    >
      {src ? (
        <img src={src} alt="" className="size-full object-cover" />
      ) : avatar ? (
        <AvatarPicture name={avatar} belt={avatarBelt ?? "white"} />
      ) : (
        initials(name)
      )}
    </span>
  );
}
