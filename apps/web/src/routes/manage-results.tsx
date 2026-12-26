// The Results tab of a competition's management pages (features/results-interface.md §5,
// design/results-upload-mockup.html): choose the files, check them, publish, and the earlier
// publications. Only these screens speak of files or JudoShiai.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, ConfirmDialog, FileChooser, Link, Notice, Skeleton, Steps } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { competitionPath } from "../lib/competition";
import { History, usePublishedAt } from "../components/results/History";
import { Refused } from "../components/results/Refused";
import { Summary } from "../components/results/Summary";
import { Warnings } from "../components/results/Warnings";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { webConfig } from "../lib/config.server";
import { formatDay } from "../lib/dates";
import { manageCompetitionPath } from "../lib/manage";
import { useManagedCompetition } from "../lib/managed-competition";
import {
  NOTHING_SHOWN,
  selectFiles,
  uploadAnswer,
  type Failure,
  type Refusal,
  type ResultsUploads,
  type UploadAnswer,
  type UploadOutcome,
  type WarningCode,
} from "../lib/results-upload";

export const handle = { manageTab: "results" };

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

type Uploads = ResultsUploads | "loading" | "denied" | "failed";

type Phase =
  | { name: "choose"; selection?: "none" | "duplicates" }
  | { name: "checking"; files: File[] }
  | { name: "summary"; files: File[]; outcome: UploadOutcome }
  | { name: "unchanged"; outcome: UploadOutcome }
  | { name: "refused"; refusals: Refusal[] }
  | { name: "published"; outcome: UploadOutcome }
  /** Someone else published, or the warnings changed: the same files are checked again. */
  | { name: "recheck"; files: File[]; reason: "conflict" | "warnings" }
  /**
   * `files` of a check that can be tried again. `isStale`: the list of publications could not be
   * read after publishing, so it doesn't tell what is shown.
   */
  | { name: "failed"; failure: Failure; files?: File[]; isStale?: boolean };

const STEP: Record<Phase["name"], number> = {
  choose: 0,
  checking: 1,
  summary: 1,
  unchanged: 1,
  refused: 1,
  recheck: 1,
  failed: 1,
  published: 3,
};

const HEADING = "font-display text-section font-extrabold text-navy-600 uppercase italic";

export default function ManageResults() {
  const t = useTranslations("manage.results");
  const { competition } = useManagedCompetition();
  const locale = useLocale();
  const call = useAuthorized();
  const [uploads, setUploads] = useState<Uploads>("loading");
  const [phase, setPhase] = useState<Phase>({ name: "choose" });
  const [confirming, setConfirming] = useState<WarningCode[] | null>(null);
  const [isPublishing, setPublishing] = useState(false);
  const [isLoadingMore, setLoadingMore] = useState(false);
  const check = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = competition.id;
  const publishedAt = usePublishedAt();

  const read = useCallback(
    async (cursor?: string): Promise<Uploads> => {
      try {
        const { data: list, response } = await call((headers) =>
          browserApi.GET("/competitions/{competitionId}/results-uploads", {
            headers,
            params: { path: { competitionId: id }, query: cursor ? { cursor } : {} },
          }),
        );
        if (response.status === 403 || response.status === 404) return "denied";
        return list ?? "failed";
      } catch {
        return "failed";
      }
    },
    [call, id],
  );
  const reload = useCallback(async () => {
    setUploads(await read());
  }, [read]);
  /** Reads the list again after a check or publishing; a failed read keeps what is shown. */
  const refresh = useCallback(async (): Promise<boolean> => {
    const next = await read();
    if (typeof next !== "string") setUploads(next);
    return typeof next !== "string";
  }, [read]);

  useEffect(() => {
    void reload();
    return () => {
      check.current?.abort();
    };
  }, [reload]);

  // What a step brings is read from its heading: the button that was pressed is gone.
  const shown = useRef<Phase["name"]>("choose");
  useEffect(() => {
    if (shown.current === phase.name) return;
    shown.current = phase.name;
    heading.current?.focus();
  }, [phase.name]);

  async function send(
    files: File[],
    publish: { version: string; accepted: WarningCode[] } | null,
    signal?: AbortSignal,
  ): Promise<UploadAnswer> {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    for (const code of publish?.accepted ?? []) form.append("acceptedWarnings", code);
    try {
      const {
        data: outcome,
        error,
        response,
      } = await call((headers) =>
        browserApi.POST("/competitions/{competitionId}/results-uploads", {
          headers,
          params: {
            path: { competitionId: id },
            query: publish ? {} : { dryRun: true },
            ...(publish && { header: { "If-Match": publish.version } }),
          },
          body: { files: [] },
          // The form is sent as it is, with the boundary the browser gives it.
          bodySerializer: () => form,
          ...(signal && { signal }),
        }),
      );
      return uploadAnswer(response.status, outcome, error, publish !== null);
    } catch {
      return { kind: "failed", failure: publish ? "unknown" : "connection" };
    }
  }

  async function checkFiles(files: File[]) {
    check.current?.abort();
    const controller = new AbortController();
    check.current = controller;
    setPhase({ name: "checking", files });
    // Asked again after each wait: the check may have been cancelled meanwhile.
    const isCancelled = () => controller.signal.aborted;
    const answer = await send(files, null, controller.signal);
    if (isCancelled()) return;
    // Someone may have published since the page was opened.
    await refresh();
    if (isCancelled()) return;
    if (answer.kind === "checked") setPhase({ name: "summary", files, outcome: answer.outcome });
    else if (answer.kind === "unchanged") {
      setPhase({ name: "unchanged", outcome: answer.outcome });
    } else if (answer.kind === "refused") setPhase({ name: "refused", refusals: answer.refusals });
    else {
      const failure = answer.kind === "failed" ? answer.failure : "unsendable";
      setPhase({ name: "failed", failure, files });
    }
  }

  async function publish(files: File[], version: string, accepted: WarningCode[]) {
    setPublishing(true);
    const answer = await send(files, { version, accepted });
    const isRead = await refresh();
    setPublishing(false);
    setConfirming(null);
    switch (answer.kind) {
      case "published":
      case "checked":
        setPhase({ name: "published", outcome: answer.outcome });
        break;
      case "unchanged":
        setPhase({ name: "unchanged", outcome: answer.outcome });
        break;
      case "refused":
        setPhase({ name: "refused", refusals: answer.refusals });
        break;
      case "conflict":
      case "warnings":
        setPhase({ name: "recheck", files, reason: answer.kind });
        break;
      case "failed":
        setPhase({ name: "failed", failure: answer.failure, isStale: !isRead });
    }
  }

  function choose(chosen: File[]) {
    const selection = selectFiles(chosen);
    if (selection.problem === null) void checkFiles(selection.files);
    else setPhase({ name: "choose", selection: selection.problem });
  }

  function startAgain() {
    check.current?.abort();
    setPhase({ name: "choose" });
  }

  async function more() {
    if (typeof uploads === "string" || !uploads.nextCursor) return;
    setLoadingMore(true);
    const next = await read(uploads.nextCursor);
    setLoadingMore(false);
    if (typeof next === "string") return;
    setUploads({ ...next, items: [...uploads.items, ...next.items] });
  }

  if (uploads === "loading") {
    return (
      <Page>
        <Skeleton label={t("loading")} />
      </Page>
    );
  }
  if (uploads === "denied" || uploads === "failed") {
    return (
      <Page>
        <h2 className={HEADING}>{t("title.publish")}</h2>
        {uploads === "denied" ? (
          <p>{t("denied")}</p>
        ) : (
          <div role="alert" className="flex flex-col items-start gap-3">
            <p>{t("loadFailed")}</p>
            <Button
              variant="secondary"
              onPress={() => {
                setUploads("loading");
                void reload();
              }}
            >
              {t("retry")}
            </Button>
          </div>
        )}
      </Page>
    );
  }

  const state = uploads.uploadState;
  const current = uploads.items.find((upload) => upload.isShown);
  const hasResults = current !== undefined;
  const history = (
    <History
      uploads={uploads.items}
      isLoadingMore={isLoadingMore}
      {...(uploads.nextCursor && { onMore: () => void more() })}
    />
  );
  // The public tab is there once something is published, and never for a cancelled one (BR-RES-001).
  const publicLink = hasResults && competition.status !== "cancelled" && (
    <p>
      <Link variant="action" href={competitionPath(competition.slug, locale, "/tulokset")}>
        {t("publicResults")}
      </Link>
    </p>
  );
  const chooser = (
    <FileChooser
      label={t("choose")}
      dropHint={t("drop")}
      hint={t("chooseHint")}
      onSelect={choose}
    />
  );
  const settings = (label: string) => (
    <p>
      <Link href={`${manageCompetitionPath(id, locale, "results")}/asetukset`}>{label}</Link>
    </p>
  );

  // A step under way is shown to its end, also when the right has just ended.
  if (state !== "open" && phase.name !== "published" && phase.name !== "failed") {
    return (
      <Page>
        <h2 ref={heading} tabIndex={-1} className={HEADING}>
          {t("title.publish")}
        </h2>
        <Closed state={state} />
        {publicLink}
        {state === "not_open" && settings(t("prepare"))}
        {(state !== "not_open" || uploads.items.length > 0) && history}
      </Page>
    );
  }

  const isCorrection = competition.status === "completed";
  const step = STEP[phase.name];
  const headingText =
    phase.name === "choose"
      ? t(isCorrection ? "title.correct" : hasResults ? "title.replace" : "title.publish")
      : t(`title.${phase.name}`);

  return (
    <Page>
      {!(phase.name === "choose" && (hasResults || isCorrection)) && (
        <Steps
          label={t("steps.label")}
          steps={[t("steps.choose"), t("steps.check"), t("steps.publish")]}
          current={step}
          doneLabel={t("steps.done")}
        />
      )}
      {/* In the page from the start, so that what it comes to say is announced. */}
      <p role="status" className="sr-only">
        {phase.name === "checking" && t("checking", { count: phase.files.length })}
        {isPublishing && t("publishing")}
      </p>
      <h2 ref={heading} tabIndex={-1} className={`border-b-2 border-navy-600 pb-2 ${HEADING}`}>
        {headingText}
      </h2>

      {phase.name === "choose" && (
        <>
          {isCorrection ? (
            <Notice tone="info" size="compact" title={t("completed.title")}>
              {t("completed.text")}
            </Notice>
          ) : (
            <p>{t(hasResults ? "replaceIntro" : "intro")}</p>
          )}
          {phase.selection && (
            <Notice
              tone="error"
              size="compact"
              title={t(`selection.${phase.selection}.title`)}
              isLive
            >
              {t(`selection.${phase.selection}.text`)}
            </Notice>
          )}
          {chooser}
          {(current?.warnings.length ?? 0) > 0 && <p>{t("warningsAgain")}</p>}
          {!hasResults && !isCorrection && (
            <p>
              {t.rich("howExport", {
                b: (chunks) => <strong>{chunks}</strong>,
              })}
            </p>
          )}
          {settings(t(hasResults ? "settings" : "allSettings"))}
          {publicLink}
          {(hasResults || isCorrection) && history}
          {!hasResults && !isCorrection && <p className="text-meta text-muted">{t("none")}</p>}
        </>
      )}

      {phase.name === "checking" && (
        <>
          <p>{t("checking", { count: phase.files.length })}</p>
          <ul className="flex flex-col text-muted">
            {phase.files.map((file) => (
              <li key={file.name}>{file.name}</li>
            ))}
          </ul>
          <div>
            <Button variant="secondary" onPress={startAgain}>
              {t("cancel")}
            </Button>
          </div>
        </>
      )}

      {phase.name === "summary" && (
        <>
          <Summary
            outcome={phase.outcome}
            hasShownResults={phase.outcome.version !== NOTHING_SHOWN}
            onPublish={setConfirming}
            onChooseOther={startAgain}
          />
          <ConfirmDialog
            isOpen={confirming !== null}
            onOpenChange={(isOpen) => {
              if (!isOpen && !isPublishing) setConfirming(null);
            }}
            title={t(
              phase.outcome.version === NOTHING_SHOWN ? "confirm.title" : "confirm.replaceTitle",
            )}
            closeLabel={t("cancel")}
            cancelLabel={t("cancel")}
            confirmLabel={t(
              phase.outcome.version === NOTHING_SHOWN ? "confirm.publish" : "confirm.replace",
            )}
            isPending={isPublishing}
            onConfirm={() => {
              if (confirming) void publish(phase.files, phase.outcome.version, confirming);
            }}
          >
            <p>
              {phase.outcome.version === NOTHING_SHOWN
                ? t("confirm.text")
                : current
                  ? t("confirm.replaceText", {
                      at: publishedAt(current.publishedAt),
                      name: current.publishedBy?.name ?? t("confirm.local"),
                    })
                  : t("confirm.replaceAll")}
            </p>
            <p>
              <strong>{t("confirm.counts", { ...phase.outcome.counts })}</strong>
            </p>
          </ConfirmDialog>
        </>
      )}

      {phase.name === "unchanged" && (
        <>
          <Notice tone="info" size="compact" title={t("unchanged.title")}>
            {t("unchanged.text")}
          </Notice>
          <Warnings outcome={phase.outcome} />
          {chooser}
          {history}
        </>
      )}

      {phase.name === "refused" && (
        <>
          <Refused refusals={phase.refusals} competition={competition} />
          {chooser}
          {settings(t("settings"))}
        </>
      )}

      {phase.name === "published" && (
        <>
          <Notice tone="info" size="compact" title={t("published.title")} isLive>
            {t("published.text", { count: phase.outcome.counts.classes })}
          </Notice>
          <p>{t("published.correct")}</p>
          <Warnings outcome={phase.outcome} />
          {publicLink}
          <div>
            <Button variant="secondary" onPress={startAgain}>
              {t("published.again")}
            </Button>
          </div>
          {history}
        </>
      )}

      {phase.name === "recheck" && (
        <>
          <Notice
            tone="warning"
            size="compact"
            title={t(`${phase.reason}.title`)}
            isLive
            actions={
              <Button onPress={() => void checkFiles(phase.files)}>{t("checkAgain")}</Button>
            }
          >
            {t(`${phase.reason}.text`)}
          </Notice>
          {history}
        </>
      )}

      {phase.name === "failed" && (
        <Failed
          failure={phase.failure}
          files={phase.files}
          onRetry={(files) => void checkFiles(files)}
          onStartAgain={() => {
            startAgain();
            void reload();
          }}
        >
          {!phase.isStale && history}
        </Failed>
      )}
    </Page>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-page px-4 py-8 hyphens-auto wrap-anywhere lg:px-10">
      <div className="flex max-w-column min-w-0 flex-col gap-6">{children}</div>
    </div>
  );
}

/** Why the caller can't publish now, and what to do (BR-RES-015, BR-RES-016). */
function Closed({ state }: { state: "not_open" | "ended" | "not_allowed" }) {
  const t = useTranslations("manage.results");
  const { competition } = useManagedCompetition();
  const call = useAuthorized();
  const [operators, setOperators] = useState("");
  const locale = useLocale();
  const id = competition.id;

  useEffect(() => {
    if (state !== "not_allowed") return;
    let active = true;
    void call((headers) =>
      browserApi.GET("/competitions/{competitionId}/staff", {
        headers,
        params: { path: { competitionId: id } },
      }),
    ).then(
      ({ data: staff }) => {
        const names = (staff?.items ?? [])
          .filter((member) => member.role === "judoshiai_operator")
          .map((member) => member.name);
        const format = new Intl.ListFormat(locale, { type: "disjunction" });
        if (active) setOperators(format.format(names));
      },
      // The text without names says enough.
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [call, id, locale, state]);

  const isCancelled = competition.status === "cancelled";
  const reason =
    state === "not_allowed"
      ? "notAllowed"
      : state === "ended"
        ? isCancelled
          ? "cancelled"
          : "ended"
        : isCancelled
          ? "cancelled"
          : competition.status === "draft"
            ? "draft"
            : "notYet";

  return (
    <Notice tone="info" size="compact" title={t(`closed.${reason}.title`)}>
      {t(`closed.${reason}.text`, {
        date: formatDay(competition.startsOn),
        operators,
        hasOperators: operators ? "yes" : "no",
      })}
    </Notice>
  );
}

/** A request that got no usable answer, with the next step. */
function Failed({
  failure,
  files,
  onRetry,
  onStartAgain,
  children,
}: {
  failure: Failure;
  files: File[] | undefined;
  onRetry: (files: File[]) => void;
  onStartAgain: () => void;
  /** The history: what is shown now. */
  children: ReactNode;
}) {
  const t = useTranslations("manage.results");
  const canRetry =
    files && (failure === "connection" || failure === "server" || failure === "too_many_requests");

  return (
    <>
      <Notice
        tone="error"
        size="compact"
        title={t(`failures.${failure}.title`)}
        isLive
        actions={
          canRetry ? (
            <Button
              variant="secondary"
              onPress={() => {
                onRetry(files);
              }}
            >
              {t("retry")}
            </Button>
          ) : (
            <Button variant="secondary" onPress={onStartAgain}>
              {t(failure === "unknown" ? "refresh" : "startAgain")}
            </Button>
          )
        }
      >
        {t(`failures.${failure}.text`)}
      </Notice>
      {children}
    </>
  );
}
