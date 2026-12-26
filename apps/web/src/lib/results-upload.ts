// The upload screens of a competition's results (features/results-interface.md §5): which of
// the chosen files are sent, and what each answer of the API means for the person publishing.
// Pure functions, so they can be tested without rendering.
import type { components } from "@judokisa/api-client";

export type UploadOutcome = components["schemas"]["ResultsUploadOutcome"];
export type UploadWarning = components["schemas"]["ResultsWarning"];
export type WarningCode = components["schemas"]["ResultsWarningCode"];
export type ResultsUpload = components["schemas"]["ResultsUpload"];
export type ResultsUploads = components["schemas"]["ResultsUploadList"];

/** The files that are sent (features/results-judoshiai-files.md §3); others stay on the device. */
export const RESULT_FILES = [
  "info.json",
  "categories.json",
  "competitors.json",
  "results.json",
  "matches.json",
];

export type Selection =
  | { problem: null; files: File[] }
  /** None of the files is among them, or one of them is there twice (two folders). */
  | { problem: "none" | "duplicates" };

/** The needed files of what was chosen, e.g. a whole folder with its pages and pictures. */
export function selectFiles(chosen: readonly File[]): Selection {
  const files = chosen.filter((file) => RESULT_FILES.includes(file.name));
  if (files.length === 0) return { problem: "none" };
  if (new Set(files.map((file) => file.name)).size < files.length) return { problem: "duplicates" };
  return { problem: null, files };
}

/** Why the files were not taken (BR-RES-017). */
export const REFUSALS = [
  "files_too_large",
  "file_missing",
  "invalid_json",
  "unexpected_form",
  "unknown_class",
  "wrong_date",
] as const;

export interface Refusal {
  code: (typeof REFUSALS)[number] | "other";
  file: string | null;
  /** Which row of the file, from 1. */
  item: number | null;
}

/**
 * What stopped a request, each with its own text and next step.
 *
 * `unknown`: publishing may or may not have happened, so the history must be looked at.
 */
export type Failure =
  | "connection"
  | "unknown"
  | "signed_out"
  | "forbidden"
  | "not_found"
  | "not_open"
  | "no_storage"
  | "too_many_requests"
  | "server"
  | "unsendable";

export type UploadAnswer =
  | { kind: "checked"; outcome: UploadOutcome }
  | { kind: "published"; outcome: UploadOutcome }
  | { kind: "unchanged"; outcome: UploadOutcome }
  | { kind: "refused"; refusals: Refusal[] }
  /** 412: someone else published after the check. */
  | { kind: "conflict" }
  /** The warnings are not the ones that were checked. */
  | { kind: "warnings" }
  | { kind: "failed"; failure: Failure };

interface ProblemBody {
  code?: string;
  errors?: { code: string; params?: Record<string, unknown> }[];
}

const isRefusal = (code: string): code is (typeof REFUSALS)[number] =>
  (REFUSALS as readonly string[]).includes(code);

function refusals(body: ProblemBody): Refusal[] {
  const list = (body.errors ?? []).map(({ code, params }): Refusal => {
    const { file, item } = params ?? {};
    return {
      code: isRefusal(code) ? code : "other",
      file: typeof file === "string" && RESULT_FILES.includes(file) ? file : null,
      item: typeof item === "number" ? item : null,
    };
  });
  return list.length > 0 ? list : [{ code: "other", file: null, item: null }];
}

/** The answer of `uploadResults`, to a check or to publishing (`isPublishing`). */
export function uploadAnswer(
  status: number,
  data: UploadOutcome | undefined,
  error: unknown,
  isPublishing: boolean,
): UploadAnswer {
  if (data) {
    if (data.outcome === "unchanged") return { kind: "unchanged", outcome: data };
    return { kind: data.outcome === "published" ? "published" : "checked", outcome: data };
  }
  const body = (typeof error === "object" && error !== null ? error : {}) as ProblemBody;
  const failed = (failure: Failure): UploadAnswer => ({ kind: "failed", failure });
  switch (status) {
    case 401:
      return failed("signed_out");
    case 403:
      return failed("forbidden");
    case 404:
      return failed("not_found");
    case 409:
      return failed("not_open");
    case 412:
      return { kind: "conflict" };
    case 413:
      return { kind: "refused", refusals: [{ code: "files_too_large", file: null, item: null }] };
    case 422:
      if (body.code === "results_files_refused") {
        return { kind: "refused", refusals: refusals(body) };
      }
      if (body.code === "warnings_not_accepted") return { kind: "warnings" };
      return failed("unsendable");
    case 429:
      return failed("too_many_requests");
    case 503:
      if (body.code === "service_unavailable") return failed("no_storage");
  }
  // A server error, or an answer of something between: publishing may have got through.
  if (status >= 500) return failed(isPublishing ? "unknown" : "server");
  return failed("unsendable");
}

export interface WarningGroup {
  code: WarningCode;
  /** How many competitors or classes the warning is about, over all its classes. */
  count: number;
  /** As received; empty when the warning is about the whole competition. */
  classNames: string[];
  /** How many of `count` are in each of those classes. */
  classes: { name: string; count: number }[];
}

/** One for each code, as each code is accepted once (BR-RES-018), in the order received. */
export function warningGroups(warnings: readonly UploadWarning[]): WarningGroup[] {
  const groups = new Map<WarningCode, WarningGroup>();
  for (const { code, className, count } of warnings) {
    const group = groups.get(code) ?? { code, count: 0, classNames: [], classes: [] };
    group.count += count;
    if (className !== null) {
      group.classNames.push(className);
      group.classes.push({ name: className, count });
    }
    groups.set(code, group);
  }
  return [...groups.values()];
}

/** The version of a competition that shows nothing from an upload yet. */
export const NOTHING_SHOWN = '"none"';
