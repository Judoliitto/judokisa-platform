// The groups of open guardian requests that an Administrator may decide (BR-ADM-021, BR-ADM-029).
import { useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { Button, Link, Notice, Skeleton, StatusBadge } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { isLocale } from "../../i18n/locale";
import {
  daysUntilRequestExpires,
  type GuardianRequest,
  type GuardianRequestPage,
} from "../../lib/admin-guardian-requests";
import { AdminTasksContext } from "../../lib/admin-tasks";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { formatFinnishDay } from "../../lib/dates";
import { adminPersonPath } from "../../lib/navigation";
import { fullName } from "../../lib/who-can-act";
import { NotFoundPage } from "../ErrorPage";
import { AdminPage } from "./AdminOnly";
import { GuardianRequestDialog, type GuardianDecision } from "./GuardianRequestDialog";

type Read = GuardianRequestPage | "forbidden" | "failed" | "cursor";
type Group = "administrator" | "family";
type Selection = { request: GuardianRequest; decision: GuardianDecision };

export function GuardianRequests({ today }: { today: string }) {
  const t = useTranslations("admin.requests");
  const { reload: reloadAdminTasks } = useContext(AdminTasksContext);
  const [revision, setRevision] = useState(0);
  const [forbidden, setForbidden] = useState(false);
  const [finished, setFinished] = useState<GuardianDecision | null>(null);
  const [selected, setSelected] = useState<(Selection & { group: Group }) | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusGroup = useRef<Group | null>(null);
  const loaded = useCallback((group: Group) => {
    if (focusGroup.current === group) {
      focusGroup.current = null;
      heading.current?.focus();
    }
  }, []);
  const deny = useCallback(() => {
    setForbidden(true);
  }, []);

  if (forbidden) return <NotFoundPage />;

  return (
    <AdminPage>
      <title>{t("title")}</title>
      <meta name="robots" content="noindex" />
      <h1
        ref={heading}
        tabIndex={-1}
        className="font-display text-title font-extrabold text-navy-600 uppercase italic"
      >
        {t("title")}
      </h1>
      {finished && <Notice tone="info" size="compact" title={t(`${finished}.done`)} isLive />}
      {(["administrator", "family"] as const).map((group) => (
        <RequestList
          key={`${group}-${String(revision)}`}
          group={group}
          today={today}
          onLoaded={loaded}
          onForbidden={deny}
          onDecide={(selection) => {
            setSelected({ ...selection, group });
          }}
        />
      ))}
      {selected && (
        <GuardianRequestDialog
          {...selected}
          onClose={() => {
            setSelected(null);
          }}
          onChanged={(decision) => {
            focusGroup.current = selected.group;
            setSelected(null);
            setFinished(decision ?? null);
            setRevision((value) => value + 1);
            reloadAdminTasks();
          }}
        />
      )}
    </AdminPage>
  );
}

function RequestList({
  group,
  today,
  onLoaded,
  onForbidden,
  onDecide,
}: {
  group: Group;
  today: string;
  onLoaded: (group: Group) => void;
  onForbidden: () => void;
  onDecide: (selection: Selection) => void;
}) {
  const t = useTranslations("admin.requests");
  const call = useAuthorized();
  const headingId = useId();
  const [page, setPage] = useState<Read | null>(null);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const firstAdded = useRef<HTMLLIElement>(null);
  const [added, setAdded] = useState<string>();
  const generation = useRef(0);
  const family = group === "family";

  const read = useCallback(
    async (cursor?: string): Promise<Read> => {
      try {
        const { data, response } = await call((headers) =>
          browserApi.GET("/admin/guardian-requests", {
            headers,
            ...((family || cursor) && {
              params: { query: { ...(family && { group }), ...(cursor && { cursor }) } },
            }),
          }),
        );
        if (response.status === 403 || response.status === 401) return "forbidden";
        if (cursor && response.status === 400) return "cursor";
        return data ?? "failed";
      } catch {
        return "failed";
      }
    },
    [call, family, group],
  );

  const reload = useCallback(async () => {
    const mine = ++generation.current;
    setPage(null);
    setAdded(undefined);
    setMore("idle");
    const next = await read();
    if (mine !== generation.current) return;
    if (next === "forbidden") onForbidden();
    else setPage(next);
  }, [onForbidden, read]);

  useEffect(() => {
    // Do not fetch for the mount that React's development checks immediately discard.
    const timer = setTimeout(() => void reload());
    return () => {
      clearTimeout(timer);
      generation.current++;
    };
  }, [reload]);

  useEffect(() => {
    if (page === null) return;
    onLoaded(group);
    if (moveFocus.current) {
      moveFocus.current = false;
      heading.current?.focus();
    }
  }, [group, onLoaded, page]);

  useEffect(() => {
    if (added) firstAdded.current?.focus();
  }, [added]);

  async function showMore(current: GuardianRequestPage) {
    if (!current.nextCursor || more === "loading") return;
    const mine = generation.current;
    setMore("loading");
    const next = await read(current.nextCursor);
    if (mine !== generation.current) return;
    if (next === "cursor") {
      moveFocus.current = true;
      void reload();
    } else if (next === "failed") {
      setMore("failed");
    } else if (next === "forbidden") {
      onForbidden();
    } else {
      setPage({ ...next, items: [...current.items, ...next.items] });
      setAdded(next.items[0]?.id);
      setMore("idle");
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} ref={heading} tabIndex={-1} className="text-card-title font-bold">
        {t(family ? "family.title" : "administratorTitle")}
      </h2>
      {page === null ? (
        <Skeleton label={t(family ? "family.loading" : "loading")} />
      ) : typeof page === "string" ? (
        <Notice
          tone="error"
          size="compact"
          title={t("loadFailed")}
          isLive
          actions={
            <Button
              variant="secondary"
              onPress={() => {
                moveFocus.current = true;
                void reload();
              }}
            >
              {t("retry")}
            </Button>
          }
        />
      ) : page.items.length === 0 ? (
        <div className="rounded-sm bg-surface px-4 py-6" role="status">
          <p className="font-bold">{t(family ? "family.empty" : "empty.title")}</p>
          {!family && <p className="text-meta text-muted">{t("empty.text")}</p>}
        </div>
      ) : (
        <>
          <p>{t(family ? "family.lead" : "lead")}</p>
          <ul
            role="list"
            aria-label={t(family ? "family.title" : "list")}
            className="divide-y divide-line border-y border-line"
          >
            {page.items.map((request) => (
              <li key={request.id} {...(added === request.id && { ref: firstAdded, tabIndex: -1 })}>
                <RequestRow
                  request={request}
                  today={today}
                  onDecide={(decision) => {
                    onDecide({ request, decision });
                  }}
                />
              </li>
            ))}
          </ul>
          {more === "failed" && (
            <Notice tone="error" size="compact" title={t("loadFailed")} isLive />
          )}
          {page.nextCursor && (
            <div className="flex">
              <Button
                variant="secondary"
                isPending={more === "loading"}
                onPress={() => void showMore(page)}
              >
                {t(more === "failed" ? "retry" : "more")}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function RequestRow({
  request,
  today,
  onDecide,
}: {
  request: GuardianRequest;
  today: string;
  onDecide: (decision: GuardianDecision) => void;
}) {
  const t = useTranslations("admin.requests");
  const current = useLocale();
  const locale = isLocale(current) ? current : "fi";
  const { subject, requester } = request;
  const explanation =
    "familyApprovers" in request
      ? t("family.approvers", {
          names: new Intl.ListFormat(locale).format(request.familyApprovers.map(fullName)),
        })
      : `${t(`reason.${request.reason.child}`)} ${t(`reason.${request.reason.guardian}`)}`;
  const guardian = fullName(requester);
  const child = fullName(subject);
  const remaining = daysUntilRequestExpires(request.expiresAt, today);
  const expiry = t("expires", { date: formatFinnishDay(request.expiresAt) });

  return (
    <div className="grid items-start gap-4 py-5 md:grid-cols-2 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-2">
      <div className="flex min-w-0 flex-col items-start">
        <p className="text-meta text-muted">{t("child")}</p>
        <Link variant="action" href={adminPersonPath(locale, subject.id)}>
          {child}
        </Link>
        <p className="text-meta text-muted">
          {t("childDetails", {
            year: subject.birthYear ?? t("noBirthYear"),
            club: subject.clubName ?? t("noClub"),
          })}
        </p>
      </div>
      <div className="flex min-w-0 flex-col items-start">
        <p className="text-meta text-muted">{t("requester")}</p>
        <Link variant="action" href={adminPersonPath(locale, requester.id)}>
          {guardian}
        </Link>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1 text-meta text-muted">
        <p>
          <time dateTime={request.requestedAt}>
            {t("requested", { date: formatFinnishDay(request.requestedAt) })}
          </time>
        </p>
        {remaining <= 7 ? (
          <StatusBadge tone="warning" variant="chip">
            <time dateTime={request.expiresAt}>{expiry}</time>
            <br />
            {t("remaining", { count: Math.max(0, remaining) })}
          </StatusBadge>
        ) : (
          <time dateTime={request.expiresAt}>{expiry}</time>
        )}
      </div>
      <p className="text-meta text-muted md:col-span-2 lg:col-span-3 lg:row-start-2">
        {explanation}
      </p>
      <div className="grid grid-cols-2 gap-3 md:col-span-2 md:flex md:flex-wrap lg:col-span-1 lg:col-start-4 lg:row-start-1 lg:justify-end">
        <Button
          aria-label={t("approve.rowLabel", { requester: guardian, child })}
          onPress={() => {
            onDecide("approve");
          }}
        >
          {t("approve.button")}
        </Button>
        <Button
          variant="secondary"
          aria-label={t("reject.rowLabel", { requester: guardian, child })}
          onPress={() => {
            onDecide("reject");
          }}
        >
          {t("reject.button")}
        </Button>
      </div>
    </div>
  );
}
