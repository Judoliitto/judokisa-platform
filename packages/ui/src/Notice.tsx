import type { ReactNode } from "react";
import { CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react";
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
  /**
   * default: a page's notice. compact: a smaller block with an icon and a left edge, inside a
   * form, panel or dialog; `variant` does not apply.
   */
  size?: "default" | "compact";
  /** Buttons or links that answer the notice. */
  actions?: ReactNode;
  /**
   * Announces a notice that appears after the page loaded: at once for an error, when the
   * reader is idle for the others.
   */
  isLive?: boolean;
}

const TONES: Record<NoticeTone, string> = {
  info: "bg-surface text-ink",
  warning: "bg-warning-bg text-warning-notice",
  error: "bg-error-banner text-on-navy",
};

const COMPACT: Record<NoticeTone, { box: string; icon: LucideIcon }> = {
  info: { box: "border-sky-500 bg-surface text-ink", icon: Info },
  warning: { box: "border-warning-bar bg-warning-bg text-warning-notice", icon: TriangleAlert },
  error: { box: "border-error-fg bg-error-bg text-error-fg", icon: CircleAlert },
};

/**
 * A notice (design-system.md §5): information, a warning or an error, always in words
 * (BR-UI-009). The error banner is the "competition cancelled" band of the F1 prototype.
 */
export function Notice({
  tone,
  title,
  children,
  variant = "block",
  size = "default",
  actions,
  isLive = false,
}: NoticeProps) {
  const role = isLive ? { role: tone === "error" ? "alert" : "status" } : {};
  const actionRow = actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>;

  if (size === "compact") {
    const { box, icon: Icon } = COMPACT[tone];
    return (
      <div {...role} className={cx("flex gap-3 rounded-sm border-l-4 px-5 py-4", box)}>
        <Icon aria-hidden="true" className="mt-1 size-5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-2 text-body">
          <p className="font-bold">{title}</p>
          {children !== undefined && <div>{children}</div>}
          {actionRow}
        </div>
      </div>
    );
  }

  return (
    <div
      {...role}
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
        {actionRow}
      </div>
    </div>
  );
}
