// The competition's status on the settings tab (F8-setup-draft, F8-setup-published): what
// it is now, and the actions its manager has: publish, cancel and complete (BR-CMP-020 to 022).
import { useEffect, useRef, useState } from "react";
import { Button, Link, Notice } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../../i18n/locale";
import { formatFinnishDay, formatFinnishTime } from "../../lib/dates";
import { dayText, statusActions, type ManagedCompetition } from "../../lib/manage";
import { StatusDialogs, type StatusAction } from "./StatusDialogs";

export interface StatusPanelProps {
  competition: ManagedCompetition;
  /** Finnish today, from the server's clock. */
  today: string;
  /** May publish, cancel and complete: competition.change_status. */
  mayChange: boolean;
}

export function StatusPanel({ competition, today, mayChange }: StatusPanelProps) {
  const t = useTranslations("manage.status");
  const locale = useLocale();
  const [action, setAction] = useState<StatusAction | null>(null);
  // What the screen reader hears: a change made here, or the competition read again (changed
  // elsewhere, so the open question closed).
  const [done, setDone] = useState<StatusAction | "refreshed" | null>(null);
  const panel = useRef<HTMLElement>(null);
  const { status } = competition;
  const can = statusActions(competition, today);
  const missing = competition.setupChecklist.length;

  // The competition was read again and no longer allows what the open question asks
  // (someone else published or cancelled it): the question goes, the panel shows the truth.
  useEffect(() => {
    if (action && !can[action]) {
      setAction(null);
      setDone("refreshed");
    }
  }, [action, can]);

  // After a change the button that opened the dialog is gone: the focus goes to the panel.
  useEffect(() => {
    if (!done) return;
    // After the dialog has given the focus back to what is no longer there.
    const frame = requestAnimationFrame(() => {
      panel.current?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [done, status]);

  const row = (term: string, value: string) => (
    <div key={term} className="flex flex-wrap gap-x-3">
      <dt className="text-muted">{term}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
  const rows: [string, string][] = [];
  if (status === "published" || status === "completed" || status === "cancelled") {
    if (competition.publishedAt) {
      rows.push([t("publishedAt"), at(competition.publishedAt, locale)]);
    }
  }
  if (status === "published") {
    const opens = competition.registrationOpensAt;
    rows.push([
      t("registration"),
      competition.registrationState === "not_open_yet" && opens
        ? t("registrationOpens", {
            date: formatFinnishDay(opens),
            time: formatFinnishTime(opens, locale),
          })
        : t(`registrationState.${competition.registrationState}`),
    ]);
    const count = competition.categories.reduce((sum, item) => sum + item.registeredCount, 0);
    rows.push([
      t("entries"),
      competition.maxEntries === null
        ? t("entriesNoMax", { count })
        : t("entriesValue", { count, max: competition.maxEntries }),
    ]);
  }
  if (status === "cancelled" && competition.cancelledAt) {
    rows.push([t("cancelledAt"), at(competition.cancelledAt, locale)]);
    const reason = competition.cancellationReason;
    if (reason) rows.push([t("reason"), (locale === "en" && reason.en) || reason.fi]);
  }
  if (status === "completed" && competition.completedAt) {
    rows.push([t("completedAt"), at(competition.completedAt, locale)]);
  }
  const publicPath = pathInLocale(`/kilpailut/${competition.slug}`, locale);
  const heading =
    status === "published" && can.complete && competition.endsOn === today
      ? t("ongoing")
      : t(`heading.${status}`);

  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-labelledby="status-heading"
      className="flex flex-col gap-4 rounded-sm border-outline border-navy-600 bg-bg p-4 shadow-card outline-hidden lg:p-5"
    >
      <p className="text-label font-bold tracking-wide text-muted uppercase">
        {t(status === "draft" ? "labelPublish" : "label")}
      </p>
      <h2
        id="status-heading"
        className="font-display text-card-title font-extrabold text-navy-600 italic"
      >
        {heading}
      </h2>
      {rows.length > 0 && (
        <dl className="flex flex-col gap-1 wrap-anywhere">
          {rows.map(([term, value]) => row(term, value))}
        </dl>
      )}
      {(status === "published" || status === "completed") && (
        <Link href={publicPath} variant="standalone">
          {t("publicPage")}
        </Link>
      )}
      <div role="status" className="sr-only">
        {done === "refreshed"
          ? t("done.refreshed", { status: t(`heading.${status}`) })
          : done
            ? t(
                `done.${done === "publish" ? "published" : done === "cancel" ? "cancelled" : "completed"}`,
              )
            : ""}
      </div>
      {mayChange && can.publish && (
        <Button
          isDisabled={!can.canPublish}
          aria-describedby="publish-why"
          onPress={() => {
            setAction("publish");
          }}
        >
          {t("publish")}
        </Button>
      )}
      {mayChange && can.publish && (
        <p id="publish-why" className="text-meta text-muted">
          {missing > 0 ? t("publishWhy") : t("publishLater")}
        </p>
      )}
      {mayChange && can.complete && (
        <Notice tone="info" size="compact" title={t("finish.title")}>
          {t("finish.now", { date: dayText(competition.endsOn) })}
        </Notice>
      )}
      {mayChange && can.complete && (
        <Button
          onPress={() => {
            setAction("complete");
          }}
        >
          {t("complete")}
        </Button>
      )}
      {mayChange && can.completeFrom && (
        <Notice tone="info" size="compact" title={t("finish.title")}>
          {t("finish.early", { date: dayText(can.completeFrom) })}
        </Notice>
      )}
      {mayChange && can.cancel && (
        <Button
          variant="danger-outline"
          onPress={() => {
            setAction("cancel");
          }}
        >
          {t("cancel")}
        </Button>
      )}
      <StatusDialogs
        competition={competition}
        today={today}
        action={action}
        onClose={() => {
          setAction(null);
        }}
        onDone={(which) => {
          setAction(null);
          setDone(which);
        }}
      />
    </section>
  );
}

function at(timestamp: string, locale: string): string {
  return `${formatFinnishDay(timestamp)} ${locale === "fi" ? "klo" : "at"} ${formatFinnishTime(timestamp, locale === "fi" ? "fi" : "en")}`;
}
