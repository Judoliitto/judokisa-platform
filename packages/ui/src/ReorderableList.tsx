import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { cx } from "./classes.ts";
import { IconButton } from "./IconButton.tsx";

export interface ReorderableItem {
  id: string;
  /** The item's name in the buttons' names and the announcement, e.g. "T15" or "Leiri". */
  name: string;
  /** What the row shows. */
  content: ReactNode;
  /** The row's own buttons, e.g. edit and delete. */
  actions?: ReactNode;
  /** Shown instead of the whole row, e.g. the item's edit form. */
  expanded?: ReactNode;
}

export interface ReorderableListLabels {
  /** A button's accessible name, e.g. "Siirrä T15 ylös". */
  moveUp: (name: string) => string;
  moveDown: (name: string) => string;
  /** Announced after a move, e.g. "T15 siirretty sijalle 2/12". The position starts at 1. */
  moved: (name: string, position: number, count: number) => string;
}

export interface ReorderableListProps {
  /** Names the list, e.g. "Sarjat kilpailujärjestyksessä". */
  label: string;
  items: readonly ReorderableItem[];
  /** The ids in their new order. The screen passes the items back in that order. */
  onReorder: (ids: string[]) => void;
  labels: ReorderableListLabels;
  /**
   * Stops reordering, e.g. while the order is being saved. The buttons stay focusable
   * (`aria-disabled`), so that a keyboard user keeps their place.
   */
  isDisabled?: boolean;
}

interface Drag {
  id: string;
  to: number;
}

// How near the window's edge a dragged row scrolls the page, and how far per movement.
const SCROLL_EDGE = 64;
const SCROLL_STEP = 16;

/**
 * A list whose order the user sets (design-system.md §5). The Move up and Move down buttons
 * are the keyboard and screen-reader way, and each move is announced; the handle drags with a
 * mouse or a finger (WCAG 2.5.7 asks for both).
 */
export function ReorderableList({
  label,
  items,
  onReorder,
  labels,
  isDisabled = false,
}: ReorderableListProps) {
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [moved, setMoved] = useState<{
    id: string;
    message: string;
    /** The order asked for: the row is marked only while the list is in it. */
    order: string;
    /** Makes each announcement new, so that a repeated one is read again. */
    count: number;
  } | null>(null);
  /** The button to focus again once the row has moved. */
  const refocus = useRef<{ id: string; step: -1 | 1 } | null>(null);
  const order = items.map((item) => item.id).join(" ");

  useLayoutEffect(() => {
    const wanted = refocus.current;
    if (!wanted) return;
    refocus.current = null;
    const row = [...(list.current?.children ?? [])].find(
      (child) => child.getAttribute("data-id") === wanted.id,
    );
    const button = (step: -1 | 1) =>
      row?.querySelector<HTMLButtonElement>(`[data-step="${String(step)}"] button`);
    const same = button(wanted.step);
    // At the top or the bottom the pressed button is disabled: the other one takes the focus.
    (same && !same.disabled ? same : button(wanted.step === 1 ? -1 : 1))?.focus();
  }, [order]);

  function move(from: number, to: number) {
    const item = items[from];
    if (isDisabled || !item || to === from || to < 0 || to >= items.length) return;
    const ids = items.map((each) => each.id);
    ids.splice(from, 1);
    ids.splice(to, 0, item.id);
    setMoved((previous) => ({
      id: item.id,
      message: labels.moved(item.name, to + 1, items.length),
      order: ids.join(" "),
      count: (previous?.count ?? 0) + 1,
    }));
    onReorder(ids);
  }

  /** The position a row dragged to the height `y` would take. */
  function positionAt(y: number, from: number): number {
    const rows = [...(list.current?.children ?? [])];
    const above = rows.filter((row, index) => {
      if (index === from) return false;
      const box = row.getBoundingClientRect();
      return y > box.top + box.height / 2;
    });
    return above.length;
  }

  function dragHandlers(id: string, from: number) {
    return {
      onPointerDown: (event: PointerEvent<HTMLSpanElement>) => {
        if (isDisabled || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ id, to: from });
      },
      onPointerMove: (event: PointerEvent<HTMLSpanElement>) => {
        if (drag?.id !== id) return;
        if (event.clientY < SCROLL_EDGE) window.scrollBy(0, -SCROLL_STEP);
        else if (event.clientY > window.innerHeight - SCROLL_EDGE) window.scrollBy(0, SCROLL_STEP);
        setDrag({ id, to: positionAt(event.clientY, from) });
      },
      onPointerUp: () => {
        if (drag?.id !== id) return;
        setDrag(null);
        move(from, drag.to);
      },
      onPointerCancel: () => {
        setDrag(null);
      },
    };
  }

  const dragged = items.findIndex((item) => item.id === drag?.id);

  return (
    <>
      <ul ref={list} aria-label={label} className="flex flex-col gap-3">
        {items.map((item, index) => {
          const isTarget = drag !== null && drag.to === index && dragged !== index;
          if (item.expanded !== undefined) {
            return (
              <li key={item.id} data-id={item.id} className="min-w-0">
                {item.expanded}
              </li>
            );
          }
          return (
            <li
              key={item.id}
              data-id={item.id}
              className={cx(
                "relative flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-border px-3 py-2",
                drag?.id === item.id ||
                  (drag === null && moved?.id === item.id && moved.order === order)
                  ? "bg-sky-50"
                  : "bg-bg",
              )}
            >
              {/* Where the dragged row would land. */}
              {isTarget && (
                <span
                  aria-hidden="true"
                  className={cx(
                    "absolute inset-x-0 h-1 bg-navy-600",
                    dragged > index ? "-top-2" : "-bottom-2",
                  )}
                />
              )}
              <div className="w-full min-w-0 md:w-auto md:flex-1">{item.content}</div>
              <div className="-ml-2 flex items-center md:order-first">
                <span
                  aria-hidden="true"
                  data-drag-handle
                  className={cx(
                    "flex size-11 shrink-0 touch-none items-center justify-center text-muted select-none",
                    isDisabled ? "cursor-default text-disabled" : "cursor-grab",
                  )}
                  {...dragHandlers(item.id, index)}
                >
                  <GripVertical className="size-5" />
                </span>
                {([-1, 1] as const).map((step) => (
                  <span key={step} data-step={step} className="flex">
                    <IconButton
                      label={(step === -1 ? labels.moveUp : labels.moveDown)(item.name)}
                      icon={step === -1 ? ChevronUp : ChevronDown}
                      isDisabled={!items[index + step]}
                      {...(isDisabled && { "aria-disabled": true })}
                      onPress={() => {
                        // Only a move that happens may ask for the focus later.
                        if (isDisabled) return;
                        refocus.current = { id: item.id, step };
                        move(index, index + step);
                      }}
                    />
                  </span>
                ))}
              </div>
              {item.actions !== undefined && (
                <div className="flex flex-wrap items-center gap-1">{item.actions}</div>
              )}
            </li>
          );
        })}
      </ul>
      {/* Always in the page, so that screen readers hear what appears in it. */}
      <p role="status" className="sr-only">
        {moved && <span key={moved.count}>{moved.message}</span>}
      </p>
    </>
  );
}
