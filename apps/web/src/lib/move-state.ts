// The selection of the Competitors tab and a move that isn't finished, held above the tabs of one
// competition's management so that they outlast a visit to the Categories tab (BR-REG-122). Only
// in memory: never stored or put in the address.
import { useCallback, useEffect, useState } from "react";
import { noticeCategories, waitFor, type MoveCategory, type WaitingMove } from "./move";
import type { EntryStatus } from "./organizer-entries";

interface State {
  /** Null when nothing is selected. `status` is the list the entries were selected in. */
  selection: { status: EntryStatus; selected: ReadonlySet<string> } | null;
  /** The move was left to add a missing category or weight class. */
  waiting: WaitingMove | null;
  /** The Competitors tab is to open the move again, with this category if one is named. */
  resume: { categoryId: string | null } | null;
  /** The Categories tab was just reached from the move. */
  isArriving: boolean;
}

const NONE: State = { selection: null, waiting: null, resume: null, isArriving: false };

export function useMoveState(categories: readonly MoveCategory[] | undefined) {
  const [state, setState] = useState(NONE);

  useEffect(() => {
    if (!categories) return;
    setState((now) => {
      if (!now.waiting) return now;
      const waiting = noticeCategories(now.waiting, categories);
      return waiting === now.waiting ? now : { ...now, waiting };
    });
  }, [categories]);

  /** Without a selection there is no move to finish. */
  const select = useCallback((status: EntryStatus, selected: ReadonlySet<string>) => {
    setState((now) => (selected.size === 0 ? NONE : { ...now, selection: { status, selected } }));
  }, []);
  const leaveForClass = useCallback((current: readonly MoveCategory[]) => {
    setState((now) => ({ ...now, waiting: waitFor(current), isArriving: true }));
  }, []);
  const arrived = useCallback(() => {
    setState((now) => (now.isArriving ? { ...now, isArriving: false } : now));
  }, []);
  const resumeMove = useCallback((categoryId: string | null) => {
    setState((now) => ({ ...now, resume: { categoryId } }));
  }, []);
  const resumed = useCallback(() => {
    setState((now) => (now.resume ? { ...now, resume: null } : now));
  }, []);

  return { ...state, select, leaveForClass, arrived, resumeMove, resumed };
}

export type MoveController = ReturnType<typeof useMoveState>;
