// The competition of a management page, shared with its tabs, and the one way they save it.
import { useCallback, useState } from "react";
import { useOutletContext } from "react-router";
import { useAuthorized, type AuthHeaders } from "./authorized";
import type { MoveController } from "./move-state";
import { saveResult, type ManagedCompetition, type SaveResult } from "./manage";

export interface ManagedCompetitionContext {
  competition: ManagedCompetition;
  /** The competition's version, for `If-Match` on every edit except a category's own. */
  etag: string;
  /** Shows the competition as a successful edit returned it. */
  apply: (competition: ManagedCompetition, etag: string) => void;
  /** Reads the competition again, e.g. after a 412. */
  reload: () => Promise<void>;
  /**
   * Another tab has been open since the page read the competition, so what has changed meanwhile
   * isn't in it.
   */
  hasChangedTab: boolean;
  /** The selection and the unfinished move, which outlast a change of tab (BR-REG-122). */
  move: MoveController;
}

export function useManagedCompetition() {
  return useOutletContext<ManagedCompetitionContext>();
}

type Answer = { data?: unknown; error?: unknown; response: Response };

function isCompetition(value: unknown): value is ManagedCompetition {
  return typeof value === "object" && value !== null && "setupChecklist" in value;
}

/**
 * Saves with `If-Match`. `conflict` stays true after a 412 until `reload`; the form keeps what
 * was typed and shows ConflictNotice. An answer that is the whole competition is shown at once;
 * after any other successful save the competition is read again.
 */
export function useVersionedSave() {
  const { etag, apply, reload } = useManagedCompetition();
  const call = useAuthorized();
  const [pending, setPending] = useState(false);
  const [conflict, setConflict] = useState(false);

  const save = useCallback(
    async (
      request: (headers: AuthHeaders, ifMatch: string) => Promise<Answer>,
    ): Promise<SaveResult> => {
      setPending(true);
      try {
        const { data, error, response } = await call((headers) => request(headers, etag));
        const result = saveResult(response, error);
        setConflict(result.outcome === "conflict");
        if (result.outcome === "saved") {
          const next = response.headers.get("ETag");
          if (isCompetition(data) && next) apply(data, next);
          else await reload();
        }
        return result;
      } catch {
        return { outcome: "failed" };
      } finally {
        setPending(false);
      }
    },
    [call, etag, apply, reload],
  );

  const reloadAfterConflict = useCallback(async () => {
    await reload();
    setConflict(false);
  }, [reload]);

  return { save, pending, conflict, reloadAfterConflict };
}
