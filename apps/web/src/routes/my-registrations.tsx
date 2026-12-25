// My registrations (F4; features/registration.md §5, BR-REG-022, 023): the user's own and their
// children's entries, and those they made for others, by competition: what each one's status is,
// until when it can be changed, and the ways to change and withdraw it.
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Button, Card, CardRow, Link, Notice, Skeleton } from "@judokisa/ui";
import { data, useLocation, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { EntryBadge } from "../components/my-registrations/EntryBadge";
import { WithdrawDialog } from "../components/my-registrations/WithdrawDialog";
import { useEntryTexts } from "../components/registration/entry-texts";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { competitionPath, dateAndTime } from "../lib/competition";
import { webConfig } from "../lib/config.server";
import { formatDateRange } from "../lib/dates";
import type { FailureReason } from "../lib/entry-submission";
import {
  byCompetition,
  changeState,
  isInForce,
  mayChange,
  myRegistrationsPath,
  participantNames,
  type CompetitionGroup,
  type Entry,
} from "../lib/my-registrations";
import { accountPath, homePath, omatPath, type PageHandle } from "../lib/navigation";
import { SessionContext } from "../lib/session";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale }) => ({ href: omatPath(locale), name: "omat.title" }),
};

// Signing in exists only locally until the identity service is deployed, as for /kirjaudu.
export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

type When = "upcoming" | "past";
interface Page {
  items: readonly Entry[];
  next: string | null;
}

export default function MyRegistrations() {
  const t = useTranslations("myRegistrations");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const signedIn = context?.session?.account.accountId;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-6 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{t("title")}</title>
      <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
        {t("title")}
      </h1>
      {context?.restoring ? (
        <Skeleton label={t("loading")} />
      ) : !signedIn ? (
        <p>
          {t("signInFirst")} <Link href={accountPath(locale)}>{t("toSignIn")}</Link>
        </p>
      ) : (
        <EntryLists key={signedIn} />
      )}
    </div>
  );
}

type Message = "saved" | "withdrawn" | "stale" | { refused: FailureReason };

function EntryLists() {
  const t = useTranslations("myRegistrations");
  const registration = useTranslations("registration");
  const locale = useLocale();
  const call = useAuthorized();
  const { state } = useLocation() as { state: { saved?: boolean } | null };
  const [lists, setLists] = useState<Record<When, Page> | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<Message | null>(state?.saved ? "saved" : null);
  const [withdrawing, setWithdrawing] = useState<Entry | null>(null);

  // Shown once: not again after a reload or Back.
  const navigate = useNavigate();
  const isSaved = state?.saved === true;
  useEffect(() => {
    if (isSaved) void navigate(".", { replace: true, state: null, preventScrollReset: true });
  }, [isSaved, navigate]);

  const read = useCallback(
    async (when: When, cursor?: string): Promise<Page> => {
      const { data: page } = await call((headers) =>
        browserApi.GET("/me/entries", {
          headers,
          params: { query: { when, ...(cursor ? { cursor } : {}) } },
        }),
      );
      if (!page) throw new Error("Cannot list entries");
      return { items: page.items, next: page.nextCursor };
    },
    [call],
  );

  useEffect(() => {
    let active = true;
    Promise.all([read("upcoming"), read("past")]).then(
      ([upcoming, past]) => {
        if (active) setLists({ upcoming, past });
      },
      () => {
        if (active) setLists("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, read]);

  // After a withdrawal, done or not, the list is read again and the row's buttons may be gone:
  // the focus goes to what says how it went.
  const messageElement = useRef<HTMLDivElement>(null);
  const focusMessage = useRef(false);
  useEffect(() => {
    if (!focusMessage.current) return;
    focusMessage.current = false;
    // After the dialog has given the focus back.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        messageElement.current?.focus();
      });
    });
  }, [lists]);
  const readAgain = (next: Message) => {
    setWithdrawing(null);
    setMessage(next);
    focusMessage.current = true;
    // Also the others' places on a waiting list may have changed.
    setAttempt(attempt + 1);
  };

  const notice = message && (
    <div ref={messageElement} tabIndex={-1}>
      {typeof message === "string" ? (
        <Notice
          key={message}
          tone={message === "stale" ? "error" : "info"}
          size="compact"
          isLive
          title={t(message)}
        />
      ) : (
        <Notice tone="error" size="compact" isLive title={t("withdrawRefused")}>
          {message.refused === "notAllowed"
            ? t("withdrawNotAllowed")
            : registration(`failure.${message.refused}`)}
        </Notice>
      )}
    </div>
  );

  if (lists === null) return <Skeleton label={t("loading")} />;
  if (lists === "failed") {
    return (
      <>
        {notice}
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{t("loadFailed")}</p>
          <Button
            variant="secondary"
            onPress={() => {
              setLists(null);
              setAttempt(attempt + 1);
            }}
          >
            {t("retry")}
          </Button>
        </div>
      </>
    );
  }

  const isEmpty = lists.upcoming.items.length === 0 && lists.past.items.length === 0;
  const list = (when: When) => (
    <EntryList
      when={when}
      page={lists[when]}
      onWithdraw={setWithdrawing}
      readMore={async (cursor) => {
        const more = await read(when, cursor);
        setLists((before) =>
          before && before !== "failed"
            ? {
                ...before,
                [when]: { items: [...before[when].items, ...more.items], next: more.next },
              }
            : before,
        );
      }}
    />
  );

  return (
    <>
      <p className="text-muted">{t("intro")}</p>
      {notice}
      {isEmpty ? (
        <p>
          {t("none")} <Link href={homePath(locale)}>{t("findCompetition")}</Link>
        </p>
      ) : (
        <>
          {list("upcoming")}
          {lists.past.items.length > 0 && list("past")}
        </>
      )}
      {withdrawing && (
        <WithdrawDialog
          entry={withdrawing}
          onClose={() => {
            setWithdrawing(null);
          }}
          onWithdrawn={() => {
            readAgain("withdrawn");
          }}
          onStale={() => {
            readAgain("stale");
          }}
          onRefused={(refused) => {
            readAgain({ refused });
          }}
        />
      )}
    </>
  );
}

function EntryList({
  when,
  page,
  onWithdraw,
  readMore,
}: {
  when: When;
  page: Page;
  onWithdraw: (entry: Entry) => void;
  readMore: (cursor: string) => Promise<void>;
}) {
  const t = useTranslations("myRegistrations");
  const [more, setMore] = useState<"loading" | "failed" | null>(null);

  return (
    <section aria-labelledby={`${when}-heading`} className="flex flex-col gap-4">
      <h2
        id={`${when}-heading`}
        className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic"
      >
        {t(when)}
      </h2>
      {page.items.length === 0 ? (
        <p className="text-muted">{t("noUpcoming")}</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
          {byCompetition(page.items).map((group) => (
            <CompetitionEntries
              key={group.competition.id}
              group={group}
              isPast={when === "past"}
              onWithdraw={onWithdraw}
            />
          ))}
        </div>
      )}
      {page.next && (
        <div className="flex flex-wrap items-center gap-4">
          <Button
            variant="secondary"
            isDisabled={more === "loading"}
            onPress={() => {
              if (!page.next) return;
              setMore("loading");
              readMore(page.next).then(
                () => {
                  setMore(null);
                },
                () => {
                  setMore("failed");
                },
              );
            }}
          >
            {t("more")}
          </Button>
          {more === "failed" && (
            <p role="alert" className="text-error-fg">
              {t("loadFailed")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function CompetitionEntries({
  group,
  isPast,
  onWithdraw,
}: {
  group: CompetitionGroup;
  isPast: boolean;
  onWithdraw: (entry: Entry) => void;
}) {
  const t = useTranslations("myRegistrations");
  const registration = useTranslations("registration");
  const locale = useLocale();
  const { competition, entries } = group;
  const texts = useEntryTexts({
    categories: entries.map((entry) => entry.category),
    extraFields: [],
  });
  const state = isPast ? null : changeState(group);
  const until = competition.changesAllowedUntil;

  return (
    <Card
      headingLevel={3}
      title={<Link href={competitionPath(competition.slug, locale)}>{competition.name}</Link>}
      details={[formatDateRange(competition.startsOn, competition.endsOn, locale), competition.city]
        .filter(Boolean)
        .join(" · ")}
      noteTone={state === "open" ? "success" : "muted"}
      note={
        state === "open" && until
          ? registration("changesUntil", dateAndTime(until, locale))
          : state === "closed"
            ? t(
                entries.some((entry) => entry.canWithdraw || mayChange(entry))
                  ? "otherChangesClosed"
                  : "changesClosed",
              )
            : state === "cancelled"
              ? t("cancelled")
              : undefined
      }
    >
      {entries.map((entry) => {
        const name = participantNames(entry);
        const entryText = texts.entryName(entry.categoryId, entry.weightClass);
        // In the buttons' names: one person can have entries in several categories.
        const named = `${name}, ${entryText}`;
        const warnings = isPast || !isInForce(entry) ? [] : entry.warnings.map(texts.warningText);
        const canChange = mayChange(entry);
        return (
          <CardRow
            key={entry.id}
            title={name}
            details={entryText}
            badge={<EntryBadge entry={entry} />}
            actions={
              canChange || entry.canWithdraw ? (
                <>
                  {canChange && (
                    <Link
                      variant="button"
                      href={`${myRegistrationsPath(locale)}/${entry.id}`}
                      aria-label={t(entry.canChangeCategory ? "changeOf" : "changeContactOf", {
                        name: named,
                      })}
                    >
                      {t(entry.canChangeCategory ? "change" : "changeContact")}
                    </Link>
                  )}
                  {entry.canWithdraw && (
                    <Button
                      variant="danger-outline"
                      aria-label={t("withdrawOf", { name: named })}
                      onPress={() => {
                        onWithdraw(entry);
                      }}
                    >
                      {t("withdraw")}
                    </Button>
                  )}
                </>
              ) : undefined
            }
          >
            <p className="text-meta text-muted">
              {t("registrant", { name: entry.registeredBy.name })}
            </p>
            {warnings.map(
              (warning) =>
                warning && (
                  <p key={warning} className="text-meta text-warning-fg">
                    {warning}
                  </p>
                ),
            )}
          </CardRow>
        );
      })}
    </Card>
  );
}
