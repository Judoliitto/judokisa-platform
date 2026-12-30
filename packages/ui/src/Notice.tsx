import { useEffect, useState, type ReactNode } from "react";
import { CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { useIsSSR } from "react-aria";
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
  /**
   * For the notice that opens a page: the title is on a row of its own also on the web, and on
   * the phone as big as a section heading. Not for a compact notice.
   */
  isLead?: boolean;
  /** Buttons or links that answer the notice. */
  actions?: ReactNode;
  /**
   * Announces a notice that appears after the page loaded: at once for an error, when the
   * reader is idle for the others. Such a notice shows a moment after it is rendered, so that
   * screen readers have the live region before its text. In the server's page it is there at
   * once.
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

// How long an empty live region is in the page before its text: screen readers announce a
// change in a region they already know, and many say nothing of one that arrives filled.
const ANNOUNCE_DELAY_MS = 100;

/**
 * The live region of a notice. On the server and at hydration it holds the notice from the
 * start; a notice added later goes into the region only once the region is there.
 */
export function LiveRegion({ role, children }: { role: "alert" | "status"; children: ReactNode }) {
  const isSSR = useIsSSR();
  const [isFilled, setFilled] = useState(isSSR);
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilled(true);
    }, ANNOUNCE_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return <div role={role}>{isFilled && children}</div>;
}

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
  isLead = false,
  actions,
  isLive = false,
}: NoticeProps) {
  const actionRow = actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>;

  let notice;
  if (size === "compact") {
    const { box, icon: Icon } = COMPACT[tone];
    notice = (
      <div className={cx("flex gap-3 rounded-sm border-l-4 px-5 py-4", box)}>
        <Icon aria-hidden="true" className="mt-1 size-5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-2 text-body wrap-anywhere hyphens-auto">
          <p className="font-bold">{title}</p>
          {children !== undefined && <div>{children}</div>}
          {actionRow}
        </div>
      </div>
    );
  } else {
    notice = (
      <div
        {...(tone === "error" ? { "data-surface": "navy" } : {})}
        className={cx(TONES[tone], variant === "block" && "rounded-sm")}
      >
        <div
          className={cx(
            "flex flex-col",
            isLead ? "gap-3 lg:gap-2" : "gap-1 lg:flex-row lg:items-baseline lg:gap-4",
            variant === "banner" ? "mx-auto max-w-page px-4 py-4 lg:px-10" : "px-5 py-4",
          )}
        >
          <p
            className={cx(
              "font-display font-extrabold uppercase italic",
              isLead ? "text-section lg:text-card-title" : "text-card-title",
            )}
          >
            {title}
          </p>
          {children !== undefined && <div className="text-body">{children}</div>}
          {actionRow}
        </div>
      </div>
    );
  }

  if (!isLive) return notice;
  return <LiveRegion role={tone === "error" ? "alert" : "status"}>{notice}</LiveRegion>;
}
