// The competitors tab of a competition's management pages (features/registration-organizers.md
// §5 "Registrations", BR-REG-101 to 104; mockup design/competitor-list-mockup.html#organizer).
// The whole list is read, then filtered, searched and sorted in the browser: names are never
// sent in a URL (BR-API-006).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Notice, Skeleton, finnishFromInstant } from "@judokisa/ui";
import { data, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { EntriesTable } from "../components/manage/EntriesTable";
import { EntryDialog } from "../components/manage/EntryDialog";
import { JudoShiaiFile } from "../components/manage/JudoShiaiFile";
import { MoveDialog, type Moved } from "../components/manage/MoveDialog";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import { manageCompetitionPath } from "../lib/manage";
import { useManagedCompetition } from "../lib/managed-competition";
import { useTaskActionBar } from "../lib/task-bar";
import {
  entryRows,
  everyPage,
  movableEntries,
  places,
  promotesByHand,
  promotionFailure,
  stillSelected,
  type CompetitionEntry,
  type EntryStatus,
} from "../lib/organizer-entries";
import type { Route } from "./+types/manage-competitors";

export const handle = { manageTab: "competitors" };

const NOTHING: ReadonlySet<string> = new Set();

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return { now: webConfig.clock.now().toISOString() };
}

export default function ManageCompetitors({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("manage.competitors");
  const { entryRights } = useManagedCompetition().competition;

  if (!entryRights.canView) {
    return (
      <Page>
        <p>{t("denied")}</p>
      </Page>
    );
  }
  return <Entries now={loaderData.now} />;
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-page min-w-0 flex-col gap-4 px-4 py-6 lg:px-10 lg:py-8">
      {children}
    </div>
  );
}

/** While there is a selection, its bar takes the bottom bar's place (design-system.md §5.3). */
function TakesBottomBar() {
  useTaskActionBar();
  return null;
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("manage.competitors");
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p>{t("loadFailed")}</p>
      <Button variant="secondary" onPress={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}

/** Buttons of the rows in the layout that is shown: the table's or the phone list's. */
const shownRows = () =>
  [...document.querySelectorAll<HTMLElement>("[data-entry]")].filter(
    (row) => row.offsetParent !== null,
  );

function Entries({ now }: { now: string }) {
  const t = useTranslations("manage.competitors");
  const { competition, move, reload } = useManagedCompetition();
  const navigate = useNavigate();
  const locale = useLocale();
  const { canEdit, canPromote } = competition.entryRights;
  const call = useAuthorized();
  const [entries, setEntries] = useState<CompetitionEntry[] | "failed" | "denied" | null>(null);
  // The selection is held above the tabs, so that it outlasts a visit to Categories
  // (BR-REG-122), with the status of the list it was made in.
  const [status, setStatus] = useState<EntryStatus>(move.selection?.status ?? "registered");
  const selected = move.selection?.selected ?? NOTHING;
  /** The move dialog, with the category it is to start with. */
  const [moving, setMoving] = useState<{ categoryId: string | null } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [promoting, setPromoting] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState<ReturnType<typeof promotionFailure> | null>(null);
  const messageElement = useRef<HTMLParagraphElement>(null);

  const read = useCallback(async () => {
    const answered = { status: 0 };
    try {
      const all = await everyPage<CompetitionEntry>(async (cursor) => {
        const { data: page, response } = await call((headers) =>
          browserApi.GET("/competitions/{competitionId}/entries", {
            headers,
            params: {
              path: { competitionId: competition.id },
              query: { limit: 200, ...(cursor ? { cursor } : {}) },
            },
          }),
        );
        answered.status = response.status;
        return page;
      });
      setEntries(all ?? (answered.status === 403 ? "denied" : "failed"));
    } catch {
      setEntries("failed");
    }
  }, [call, competition.id]);

  useEffect(() => {
    void read();
  }, [read]);

  const rows = useMemo(
    () =>
      Array.isArray(entries)
        ? entryRows(
            entries,
            competition.categories.map(({ id }) => id),
          )
        : [],
    [entries, competition.categories],
  );

  const statusRows = useMemo(
    () => rows.filter(({ entry }) => entry.status === status),
    [rows, status],
  );
  const movable = movableEntries(
    statusRows.map(({ entry }) => entry),
    { canEdit, competitionStatus: competition.status },
  );
  // After a new read, what is gone or can't be moved any more leaves the selection for good.
  const isRead = Array.isArray(entries);
  const kept = isRead ? stillSelected(selected, movable) : selected;
  useEffect(() => {
    if (kept === selected) return;
    move.select(status, kept);
    if (kept.size === 0 && (moving || move.resume)) {
      setMoving(null);
      setMessage(t("move.gone"));
    }
  });
  // Back from the Categories tab: the move opens again.
  useEffect(() => {
    if (!isRead || !move.resume) return;
    if (kept.size > 0) setMoving(move.resume);
    move.resumed();
  });

  /** For a dialog that nothing on this tab opened: the button that would have. */
  const focusMove = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          document.querySelector<HTMLElement>("[data-move] button")?.focus();
        }
      });
    });
  };

  async function moved({ count, target, leftOut }: Moved) {
    setMoving(null);
    move.select(status, NOTHING);
    setFailure(null);
    await read();
    setMessage(
      [
        t("move.done", { count, target }),
        leftOut.length > 0 && t("move.leftOut", { names: leftOut.join(", ") }),
      ]
        .filter(Boolean)
        .join(" "),
    );
    focusEntry([]);
  }

  /**
   * Gives the focus to the entry's row, or when the row has left the view to the one that took
   * its place; without rows to the message. After a dialog has given the focus back.
   */
  const focusEntry = (ids: readonly string[]) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        for (const id of ids) {
          const row = shownRows().find((each) => each.dataset["entry"] === id);
          const button =
            row?.querySelector<HTMLElement>('[data-action="edit"] button') ??
            row?.querySelector<HTMLElement>("button:not([disabled])");
          if (button) {
            button.focus();
            return;
          }
        }
        messageElement.current?.focus();
      });
    });
  };
  /** The entry's row, then the rows after it and before it, as they are now. */
  const neighbours = (id: string) => {
    const ids = shownRows().map((row) => row.dataset["entry"] ?? "");
    const at = ids.indexOf(id);
    return at < 0 ? [id] : [id, ...ids.slice(at + 1), ...ids.slice(0, at).reverse()];
  };

  async function changed(id: string, done: string) {
    const around = neighbours(id);
    setEditing(null);
    setFailure(null);
    await read();
    setMessage(done);
    focusEntry(around);
  }

  async function promote(entry: CompetitionEntry, name: string) {
    if (promoting) return;
    const around = neighbours(entry.id);
    setPromoting(entry.id);
    setMessage("");
    setFailure(null);
    let result: ReturnType<typeof promotionFailure> | null = null;
    try {
      const { error, response } = await call((headers) =>
        browserApi.POST("/entries/{entryId}/promote", {
          headers,
          params: { path: { entryId: entry.id }, header: { "If-Match": entry.version } },
        }),
      );
      if (!response.ok) result = promotionFailure(response.status, error?.code);
    } catch {
      result = "failed";
    }
    // Also after a refusal: the list may have changed.
    await read();
    setPromoting(null);
    setFailure(result);
    if (!result) setMessage(t("promote.done", { name }));
    focusEntry(around);
  }

  if (entries === null) {
    return (
      <Page>
        <Skeleton label={t("loading")} />
      </Page>
    );
  }
  if (entries === "denied") {
    return (
      <Page>
        <p role="alert">{t("denied")}</p>
      </Page>
    );
  }
  if (entries === "failed") {
    return (
      <Page>
        <LoadFailed
          onRetry={() => {
            setEntries(null);
            void read();
          }}
        />
      </Page>
    );
  }

  const room = places(entries, competition);
  const byHand = promotesByHand(competition, now);
  const nameOf = (entry: CompetitionEntry) =>
    entry.participants.map(({ firstName, lastName }) => `${lastName} ${firstName}`).join(" & ");
  const edited = entries.find(({ id }) => id === editing);
  const note = () => {
    if (competition.status !== "published") return null;
    if (!byHand) return t("automatic");
    if (room.free === null) return null;
    return room.free === 0 ? t("full") : t("free", { count: room.free });
  };
  const noteText = status === "waitlisted" ? note() : null;
  const opens =
    competition.registrationOpensAt !== null &&
    Date.parse(competition.registrationOpensAt) > Date.parse(now)
      ? finnishFromInstant(competition.registrationOpensAt).date
      : null;

  return (
    <Page>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="font-display text-section font-extrabold text-navy-600 uppercase italic">
          {t("heading")}
        </h2>
        {competition.maxEntries !== null && (
          <p className="text-meta text-muted">
            {t("places", { registered: room.registered, max: competition.maxEntries })}
          </p>
        )}
      </div>
      {noteText && <Notice tone="info" size="compact" title={noteText} />}
      <p
        ref={messageElement}
        role="status"
        tabIndex={-1}
        className="text-meta font-semibold text-success-fg empty:sr-only"
      >
        {message}
      </p>
      {failure && (
        <Notice tone="error" size="compact" isLive title={t("promote.title")}>
          {t(`promote.${failure}`)}
        </Notice>
      )}
      {entries.length > 0 && <JudoShiaiFile competitionId={competition.id} entries={entries} />}
      {entries.length === 0 ? (
        <p className="rounded-sm bg-surface p-6">
          {opens ? t("noneOpens", { date: opens }) : t("none")}
        </p>
      ) : (
        <EntriesTable
          competition={competition}
          rows={statusRows}
          entries={entries}
          status={status}
          onStatus={(next) => {
            setStatus(next);
            move.select(next, NOTHING);
            setMessage("");
            setFailure(null);
          }}
          canEdit={canEdit}
          movable={movable}
          selected={kept}
          onSelect={(next) => {
            move.select(status, next);
          }}
          selectionActions={
            <span data-move>
              <Button
                variant="accent"
                onPress={() => {
                  setMessage("");
                  setFailure(null);
                  setMoving({ categoryId: null });
                }}
              >
                {t("selection.move")}
              </Button>
            </span>
          }
          actions={{
            edit: (entry) => {
              setMessage("");
              setFailure(null);
              setEditing(entry.id);
            },
            promotion: (entry) => {
              if (!canPromote || !byHand || entry.status !== "waitlisted") return null;
              const categoryFull = room.isCategoryFull(entry.category.id);
              return {
                isDisabled: room.free === 0 || categoryFull || promoting !== null,
                // A full competition is said above the list.
                reason: room.free !== 0 && categoryFull ? t("categoryFull") : undefined,
                isPending: promoting === entry.id,
                promote: () => void promote(entry, nameOf(entry)),
              };
            },
          }}
        />
      )}
      {kept.size > 0 && <TakesBottomBar />}
      {moving && kept.size > 0 && (
        <MoveDialog
          competition={competition}
          rows={rows}
          chosen={rows.filter(({ id }) => kept.has(id))}
          categoryId={moving.categoryId}
          onRefresh={async () => {
            await Promise.all([read(), reload()]);
          }}
          onClose={() => {
            setMoving(null);
            focusMove();
          }}
          onMoved={(result) => void moved(result)}
          onNewCategory={() => {
            setMoving(null);
            move.leaveForClass(competition.categories);
            void navigate(manageCompetitionPath(competition.id, locale, "categories"));
          }}
        />
      )}
      {edited && (
        <EntryDialog
          key={`${edited.id}/${edited.version}`}
          competition={competition}
          entry={edited}
          name={nameOf(edited)}
          onClose={() => {
            setEditing(null);
            focusEntry(neighbours(edited.id));
          }}
          onSaved={() => void changed(edited.id, t("dialog.saved", { name: nameOf(edited) }))}
          onWithdrawn={() => void changed(edited.id, t("withdraw.done", { name: nameOf(edited) }))}
          onReload={() => void read()}
        />
      )}
    </Page>
  );
}
