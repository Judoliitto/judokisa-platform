import { cx } from "./classes.ts";

export interface AvatarProps {
  /** The person's name; its first letters are shown when there is no picture. */
  name: string;
  /** The picture's address, on our own origin (BR-UI-006). */
  src?: string;
  /** md (44 px) in lists; sm (40 px) in the header. */
  size?: "sm" | "md";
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

function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : [words[0]];
  return letters
    .map((word) => Array.from(word ?? "")[0] ?? "")
    .join("")
    .toLocaleUpperCase("fi");
}

/** A person as a circle: their picture or initials (design-system.md §5). */
export function Avatar({ name, src, size = "md", tone = "tint", label }: AvatarProps) {
  return (
    <span
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      className={cx(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full text-meta font-bold",
        size === "md" ? "size-11" : "size-10",
        TONES[tone],
      )}
    >
      {src ? <img src={src} alt="" className="size-full object-cover" /> : initials(name)}
    </span>
  );
}
