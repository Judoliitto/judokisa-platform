// Moving the selected entries to one weight class (features/registration-organizers.md
// BR-REG-115 to BR-REG-118, §5 "Move to class"; mockup design/merge-classes-mockup.html). The
// preview is the API's dry run; names come from the list the tab has already read. Nothing is
// accepted on the organizer's behalf, and a refusal keeps what they chose.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Checkbox, Dialog, Notice, Select, Skeleton, StatusBadge } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { searchText } from "../../lib/competitors";
import type { ManagedCompetition } from "../../lib/manage";
import {
  MOVE_LIMIT,
  defaultTarget,
  movePlan,
  targetCategories,
  weightFor,
  type MoveItem,
  type MoveResult,
  type Target,
} from "../../lib/move";
import type { EntryRow } from "../../lib/organizer-entries";
import { useCompetitorCells } from "../competitor-cells";
import { useEntryTexts } from "../registration/entry-texts";

/** Why the move, or its preview, was refused, as a key of `manage.competitors.move.problem`. */
type Problem = "changed" | "check" | "ended" | "denied" | "failed";

/** What a preview is asked about. */
type Asked = Pick<MoveRequest, "target" | "entries">;

interface MoveRequest {
  target: Target;
  entries: { id: string; version: string }[];
  acceptWarnings: boolean;
  overCapacity: boolean;
}

export interface Moved {
  /** How many entries changed their class. */
  count: number;
  /** The class they are in now, e.g. "P15 · U15 pojat −50 kg". */
  target: string;
  /** The names of those left out. */
  leftOut: string[];
}

export function MoveDialog({
  competition,
  rows,
  chosen,
  categoryId,
  onRefresh,
  onClose,
  onMoved,
  onNewCategory,
}: {
  competition: ManagedCompetition;
  /** Every entry of the competition. */
  rows: readonly EntryRow[];
  /** The selected ones, in the list's default order. */
  chosen: readonly EntryRow[];
  /** The category to start with, e.g. the one just added for this move. */
  categoryId: string | null;
  /** Reads the entries and the competition again. */
  onRefresh: () => Promise<void>;
  onClose: () => void;
  onMoved: (moved: Moved) => void;
  onNewCategory: () => void;
}) {
  const t = useTranslations("manage.competitors.move");
  const competitors = useTranslations("manage.competitors");
  const call = useAuthorized();
  const { categoryName, weightName, entryName, warningText } = useEntryTexts(competition);
  const cells = useCompetitorCells(competition.level === "KV");

  const categories = targetCategories(competition.categories);
  const [wanted, setWanted] = useState<Target | null>(() =>
    defaultTarget(
      competition.categories,
      chosen.map(({ entry }) => entry),
      categoryId,
    ),
  );
  // The category or class may have gone while the dialog was open.
  const category = categories.find(({ id }) => id === wanted?.categoryId) ?? categories[0];
  const target = category && {
    categoryId: category.id,
    weightClass: weightFor(category.weightClasses, wanted?.weightClass ?? null),
  };

  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const [accepted, setAccepted] = useState<{ warnings: string | null; excess: string | null }>({
    warnings: null,
    excess: null,
  });
  const [showProblems, setShowProblems] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [preview, setPreview] = useState<{ key: string; result: MoveResult | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isSending, setSending] = useState(false);
  const sending = useRef(false);
  /** Dry runs refused one after another: reading again didn't help. */
  const refusals = useRef(0);
  const body = useRef<HTMLDivElement>(null);
  const notice = useRef<HTMLDivElement>(null);

  const isTooMany = chosen.length > MOVE_LIMIT;
  // What the preview is of. An answer for something else is never shown.
  const key =
    isTooMany || !target || chosen.length === 0
      ? null
      : JSON.stringify({
          target,
          entries: chosen.map(({ entry }) => ({ id: entry.id, version: entry.version })),
          attempt,
        });

  const send = ({ target: to, ...request }: MoveRequest, dryRun: boolean) =>
    call((headers) =>
      browserApi.POST("/competitions/{competitionId}/entry-moves", {
        headers,
        params: {
          path: { competitionId: competition.id },
          ...(dryRun && { query: { dryRun } }),
        },
        body: { ...request, ...to },
      }),
    );

  /** What a refusal says, and what is read again because of it. */
  async function refused(status: number, code: string | undefined) {
    const why: Problem =
      status === 412 || code === "invalid_status_change" || code === "validation_failed"
        ? "changed"
        : code === "already_entered" || code === "category_full" || code === "eligibility_warning"
          ? "check"
          : code === "competition_ended"
            ? "ended"
            : status === 403
              ? "denied"
              : "failed";
    setProblem(why);
    if (why === "failed" || why === "denied") return false;
    await onRefresh();
    if (why === "ended") return false;
    setAttempt((count) => count + 1);
    return true;
  }

  useEffect(() => {
    if (!key) return;
    const request = new AbortController();
    const { target: to, entries } = JSON.parse(key) as Asked;
    const asked = { target: to, entries, acceptWarnings: false, overCapacity: false };
    void (async () => {
      try {
        const { data, error, response } = await send(asked, true);
        if (request.signal.aborted) return;
        if (data) {
          refusals.current = 0;
          setPreview({ key, result: data });
          return;
        }
        refusals.current += 1;
        if (refusals.current > 2 || !(await refused(response.status, error.code))) {
          setPreview({ key, result: null });
        }
      } catch {
        if (!request.signal.aborted) setPreview({ key, result: null });
      }
    })();
    return () => {
      request.abort();
    };
    // The key holds everything the request is made of.
  }, [key]);

  const current = preview !== null && preview.key === key ? preview : null;
  const result = current?.result ?? null;
  const isLoading = key !== null && current === null;

  const rowOf = new Map(rows.map((row) => [row.id, row]));
  const changing = new Set(
    chosen.filter(({ categoryId: from }) => from !== target?.categoryId).map(({ id }) => id),
  );
  const plan = result && movePlan(result, changing, excluded);

  // Someone registered into the class since the list was read: read it again.
  const isUnknown = result?.target.entryIds.some((id) => !rowOf.has(id)) === true;
  useEffect(() => {
    if (isUnknown) void onRefresh();
  }, [isUnknown, key]);

  const nameOf = (row: EntryRow) =>
    row.participants.map(({ firstName, lastName }) => `${lastName} ${firstName}`).join(" & ");
  const classOf = (row: EntryRow) =>
    [row.categoryCode, row.weightClass && weightName(row.weightClass)].filter(Boolean).join(" ");
  const chosenRows = (items: readonly MoveItem[]) =>
    items.flatMap(({ entryId }) => {
      const row = rowOf.get(entryId);
      return row ? [row] : [];
    });

  const isWarningAccepted = plan !== null && accepted.warnings === plan.warningsKey;
  const isExcessAccepted = plan !== null && accepted.excess === plan.excessKey;
  // A Competition Responsible moves only what fits (BR-REG-107).
  const { canExceedCapacity } = competition.entryRights;
  const canMove =
    plan !== null &&
    (canExceedCapacity || plan.over.length === 0) &&
    problem !== "ended" &&
    problem !== "denied" &&
    (plan.going.length > 0 || plan.unresolved.length > 0);

  async function move() {
    if (sending.current || !plan || !target || !canMove) return;
    const isUnanswered =
      plan.unresolved.length > 0 ||
      (plan.warned.length > 0 && !isWarningAccepted) ||
      (plan.over.length > 0 && !isExcessAccepted);
    if (isUnanswered) {
      setShowProblems(true);
      requestAnimationFrame(() => {
        body.current?.querySelector<HTMLElement>("input[aria-invalid=true]")?.focus();
      });
      return;
    }
    sending.current = true;
    setSending(true);
    setProblem(null);
    const leftOut = chosenRows(plan.entered).filter(({ id }) => excluded.has(id));
    try {
      const { data, error, response } = await send(
        {
          target,
          entries: chosen
            .filter(({ id }) => plan.sent.includes(id))
            .map(({ entry }) => ({ id: entry.id, version: entry.version })),
          acceptWarnings: plan.warned.length > 0,
          overCapacity: plan.over.length > 0,
        },
        false,
      );
      if (data) {
        onMoved({
          count: data.entries.filter(({ outcome }) => outcome === "moved").length,
          target: entryName(target.categoryId, target.weightClass),
          leftOut: leftOut.map(nameOf),
        });
        return;
      }
      setShowProblems(false);
      await refused(response.status, error.code);
      requestAnimationFrame(() => {
        notice.current?.scrollIntoView({ block: "nearest" });
      });
    } catch {
      setProblem("failed");
    }
    sending.current = false;
    setSending(false);
  }

  function choose(next: Target) {
    setWanted(next);
    setExcluded(new Set());
    setAccepted({ warnings: null, excess: null });
    setShowProblems(false);
    setProblem(null);
    refusals.current = 0;
  }

  const classCount = (weightClass: string) =>
    rows.filter(
      (row) =>
        row.categoryId === target?.categoryId &&
        row.weightClass === weightClass &&
        (row.entry.status === "registered" || row.entry.status === "waitlisted"),
    ).length;

  // Those who come first, then those already in the class, each by name.
  const byName = (a: EntryRow, b: EntryRow) => searchText(a).localeCompare(searchText(b), "fi");
  const coming = plan ? chosenRows(plan.going).toSorted(byName) : [];
  const after = result
    ? [
        ...coming,
        ...result.target.entryIds
          .filter((id) => !coming.some((row) => row.id === id))
          .flatMap((id) => rowOf.get(id) ?? [])
          .toSorted(byName),
      ]
    : [];
  const itemOf = new Map(plan?.going.map((item) => [item.entryId, item]));
  const overIds = new Set(plan?.over.map(({ entryId }) => entryId));

  const warningTexts = [
    ...new Set(
      plan?.warned.flatMap(({ warnings }) =>
        warnings.flatMap((warning) =>
          warning.code === "date_of_birth_missing" ? [] : (warningText(warning) ?? []),
        ),
      ),
    ),
  ];
  const targetName = target ? entryName(target.categoryId, target.weightClass) : "";

  const chips = (row: EntryRow): ReactNode => {
    const item = itemOf.get(row.id);
    const codes = new Set<string>(item?.warnings.map(({ code }) => code));
    return (
      <>
        {item && (
          <StatusBadge tone="success" variant="chip">
            {t("comes", { from: classOf(row) })}
          </StatusBadge>
        )}
        {row.entry.status === "waitlisted" && (
          <StatusBadge tone="warning" variant="chip">
            {competitors("statusName.waitlisted")}
          </StatusBadge>
        )}
        {overIds.has(row.id) && (
          <StatusBadge tone="warning" variant="chip">
            {t("overChip")}
          </StatusBadge>
        )}
        {(
          [
            ["age_ineligible", "age"],
            ["gender_ineligible", "gender"],
            ["date_of_birth_missing", "dob_missing"],
          ] as const
        ).map(
          ([code, flag]) =>
            codes.has(code) && (
              <StatusBadge key={code} tone="warning" variant="chip">
                {competitors(`flag.${flag}`)}
              </StatusBadge>
            ),
        )}
      </>
    );
  };

  const registrationState = competition.registrationState;
  const summary = plan
    ? [
        t("summary.after", { target: targetName, count: after.length }),
        plan.warned.length > 0 && t("summary.warnings", { count: plan.warned.length }),
        plan.entered.length > 0 && t("summary.entered", { count: plan.entered.length }),
        plan.over.length > 0 && t("summary.over", { count: plan.over.length }),
      ]
        .filter(Boolean)
        .join(" ")
    : isLoading
      ? t("loading")
      : "";

  return (
    <Dialog
      isOpen
      onOpenChange={onClose}
      title={t("title")}
      closeLabel={competitors("dialog.close")}
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            {competitors(isTooMany ? "dialog.close" : "dialog.cancel")}
          </Button>
          {!isTooMany && (
            <Button
              isDisabled={!isLoading && !canMove}
              isPending={isLoading || isSending}
              onPress={() => void move()}
            >
              {plan && plan.going.length > 0
                ? t("moveCount", { count: plan.going.length })
                : t("move")}
            </Button>
          )}
        </>
      }
    >
      {isTooMany ? (
        <Notice tone="warning" size="compact" title={t("tooMany.title", { max: MOVE_LIMIT })}>
          {t("tooMany.text", { count: chosen.length })}
        </Notice>
      ) : (
        <div ref={body} className="flex min-w-0 flex-col gap-4 wrap-anywhere hyphens-auto">
          <p>{t("selected", { count: chosen.length, staying: plan?.staying.length ?? 0 })}</p>
          <div ref={notice}>
            {problem && (
              <Notice key={problem} tone="error" size="compact" isLive title={t("problem.title")}>
                {t(`problem.${problem}`)}
              </Notice>
            )}
          </div>
          <section aria-label={t("chosen")} className="flex flex-col gap-1">
            <h3 className="text-label font-extrabold tracking-wide text-muted uppercase">
              {t("chosen")}
            </h3>
            <ul className="flex flex-col gap-1 text-meta">
              {chosen.map((row) => (
                <li key={row.id} className="flex flex-wrap justify-between gap-x-3">
                  <span className="font-bold">{nameOf(row)}</span>
                  <span>{classOf(row)}</span>
                </li>
              ))}
            </ul>
          </section>
          {target && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <Select
                name="targetCategory"
                label={t("category")}
                value={target.categoryId}
                onChange={(value) => {
                  const next = categories.find(({ id }) => id === value);
                  if (next) {
                    choose({
                      categoryId: next.id,
                      weightClass: weightFor(next.weightClasses, target.weightClass),
                    });
                  }
                }}
                options={categories.map(({ id }) => ({
                  value: id,
                  label: categoryName(id) ?? id,
                }))}
              />
              <Select
                name="targetWeight"
                label={t("weightClass")}
                value={target.weightClass}
                onChange={(weightClass) => {
                  choose({ categoryId: target.categoryId, weightClass });
                }}
                options={category.weightClasses.map((value) => ({
                  value,
                  label: t("weightOption", {
                    weight: weightName(value),
                    count: classCount(value),
                  }),
                }))}
              />
            </div>
          )}
          {competition.editRights.canEditSettings && (
            <div className="flex flex-wrap items-center gap-x-2 text-meta text-muted">
              <p>{t("missing")}</p>
              <Button variant="text" onPress={onNewCategory}>
                {t("newCategory")}
              </Button>
            </div>
          )}
          <p role="status" className="sr-only">
            {summary}
          </p>
          {isLoading && <Skeleton label={t("loading")} />}
          {current && !result && (
            <div className="flex flex-col items-start gap-2">
              <p role="alert" className="text-error-fg">
                {t("previewFailed")}
              </p>
              <Button
                variant="secondary"
                onPress={() => {
                  refusals.current = 0;
                  setProblem(null);
                  void onRefresh().then(() => {
                    setAttempt((count) => count + 1);
                  });
                }}
              >
                {competitors("retry")}
              </Button>
            </div>
          )}
          {plan && target && (
            <>
              {plan.entered.length > 0 && (
                <Notice
                  tone="warning"
                  size="compact"
                  title={t("entered.title", { count: plan.entered.length, code: category.code })}
                >
                  <p>{t("entered.text")}</p>
                  {chosenRows(plan.entered).map((row) => (
                    <Checkbox
                      key={row.id}
                      label={t("entered.leaveOut", { name: nameOf(row), from: classOf(row) })}
                      isSelected={excluded.has(row.id)}
                      onChange={(isSelected) => {
                        const next = new Set(excluded);
                        if (isSelected) next.add(row.id);
                        else next.delete(row.id);
                        setExcluded(next);
                      }}
                      errorMessage={
                        showProblems && !excluded.has(row.id) ? t("entered.required") : undefined
                      }
                    />
                  ))}
                </Notice>
              )}
              {plan.warned.length > 0 && (
                <Notice
                  tone="warning"
                  size="compact"
                  title={t("warnings.title", { count: plan.warned.length })}
                >
                  <p>{warningTexts.join(" ")}</p>
                  <ul className="list-disc pl-5">
                    {chosenRows(plan.warned).map((row) => (
                      <li key={row.id}>
                        <b>{nameOf(row)}</b>
                        {", "}
                        {t("warnings.person", {
                          year: String(row.participants[0]?.birthYear ?? "–"),
                          from: classOf(row),
                        })}
                      </li>
                    ))}
                  </ul>
                  <Checkbox
                    label={t("warnings.accept")}
                    isSelected={isWarningAccepted}
                    onChange={(isSelected) => {
                      setAccepted({ ...accepted, warnings: isSelected ? plan.warningsKey : null });
                    }}
                    errorMessage={
                      showProblems && !isWarningAccepted ? t("warnings.required") : undefined
                    }
                  />
                </Notice>
              )}
              {plan.over.length > 0 && (
                <Notice
                  tone="warning"
                  size="compact"
                  title={t("over.title", { code: category.code })}
                >
                  <p>
                    {t("over.text", {
                      free: result.target.freePlaces ?? 0,
                      incoming: plan.incoming.length,
                      max: result.target.maxEntries ?? 0,
                      over: plan.over.length,
                    })}
                  </p>
                  {canExceedCapacity ? (
                    <Checkbox
                      label={t("over.accept")}
                      isSelected={isExcessAccepted}
                      onChange={(isSelected) => {
                        setAccepted({ ...accepted, excess: isSelected ? plan.excessKey : null });
                      }}
                      errorMessage={
                        showProblems && !isExcessAccepted ? t("over.required") : undefined
                      }
                    />
                  ) : (
                    <p>{t("over.notAllowed")}</p>
                  )}
                </Notice>
              )}
              <section
                aria-label={t("after", { target: targetName })}
                className="rounded-sm border border-line"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 bg-surface px-3 py-2">
                  <h3 className="font-bold text-navy-600">{t("after", { target: targetName })}</h3>
                  <p className="text-meta text-muted">{t("count", { count: after.length })}</p>
                </div>
                <ul>
                  {after.map((row) => {
                    const { title, detail, detailEnd } = cells.item(row);
                    return (
                      <li
                        key={row.id}
                        className="flex flex-col gap-1 border-t border-line px-3 py-2"
                      >
                        <div className="font-bold">{title}</div>
                        <div className="flex flex-wrap gap-x-2 text-meta text-muted">
                          <span>{detail}</span>
                          <span>{detailEnd}</span>
                        </div>
                        <div className="flex flex-wrap gap-2 empty:hidden">{chips(row)}</div>
                      </li>
                    );
                  })}
                  {after.length === 0 && (
                    <li className="border-t border-line px-3 py-2">{t("empty")}</li>
                  )}
                </ul>
              </section>
              {(registrationState === "open" || registrationState === "full") && (
                <Notice tone="info" size="compact" title={t("open")} />
              )}
              <p className="text-meta text-muted">
                {plan.going.length > 0 || plan.unresolved.length > 0 ? t("message") : t("none")}
              </p>
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
