import type { ReactNode } from "react";
import { cx } from "./classes.ts";

export type NoticeTone = "info" | "warning" | "error";

export interface NoticeProps {
  tone: NoticeTone;
  /** The notice in a few words, e.g. "Kilpailu on peruttu". */
  title: string;
  /** The details, e.g. the cancellation reason. */
  children?: ReactNode;
  /** banner: a full-width band at the top of a page. block: a panel in the content. */
  variant?: "banner" | "block";
}

const TONES: Record<NoticeTone, string> = {
  info: "bg-surface text-ink",
  warning: "bg-warning-bg text-warning-notice",
  error: "bg-error-banner text-on-navy",
};

/**
 * A notice (design-system.md §5): information, a warning or an error, always in words
 * (BR-UI-009). The error banner is the "competition cancelled" band of the F1 prototype.
 */
export function Notice({ tone, title, children, variant = "block" }: NoticeProps) {
  return (
    <div
      {...(tone === "error" ? { "data-surface": "navy" } : {})}
      className={cx(TONES[tone], variant === "block" && "rounded-sm")}
    >
      <div
        className={cx(
          "flex flex-col gap-1 lg:flex-row lg:items-baseline lg:gap-4",
          variant === "banner" ? "mx-auto max-w-page px-4 py-4 lg:px-10" : "px-5 py-4",
        )}
      >
        <p className="font-display text-card-title font-extrabold uppercase italic">{title}</p>
        {children !== undefined && <div className="text-body">{children}</div>}
      </div>
    </div>
  );
}
