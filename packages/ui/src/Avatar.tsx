import { cx } from "./classes.ts";

export interface AvatarProps {
  /** The person's name; its first letters are shown when there is no picture. */
  name: string;
  /** The picture's address, on our own origin (BR-UI-006). */
  src?: string;
  /** md (44 px) in lists; sm (40 px) in the header. */
  size?: "sm" | "md";
  /** tint: on white. on-navy: white, in the header. */
  tone?: "tint" | "on-navy";
  /**
   * The accessible name, when the avatar stands alone. Without it the avatar is decorative:
   * the name is in the text beside it.
   */
  label?: string;
}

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
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full text-meta font-bold text-navy-600",
        size === "md" ? "size-11" : "size-10",
        tone === "tint" ? "bg-sky-50" : "bg-bg",
      )}
    >
      {src ? <img src={src} alt="" className="size-full object-cover" /> : initials(name)}
    </span>
  );
}
