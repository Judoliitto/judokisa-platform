import { useEffect, type ReactNode } from "react";
import { lazyPart, useLazyPart } from "./lazy-part.ts";

export type DialogTone = "default" | "danger";

export interface DialogProps {
  isOpen: boolean;
  /** Called with false by the close button and Escape. */
  onOpenChange: (isOpen: boolean) => void;
  /** The heading, and the dialog's accessible name. */
  title: string;
  /** The heading in capitals, as Valikko's. */
  uppercaseTitle?: boolean;
  /** The close button's accessible name, e.g. "Sulje". */
  closeLabel: string;
  /** danger: a red top edge, for what cannot be undone. */
  tone?: DialogTone;
  /** `alertdialog` when the reader must answer before going on. */
  role?: "dialog" | "alertdialog";
  /** Keyboard scroll target for long read-only content. */
  isContentFocusable?: boolean;
  children: ReactNode;
  /**
   * The footer's buttons, the primary one last: it is on the right on the web and on top on
   * the phone.
   */
  actions?: ReactNode;
}

const frame = lazyPart(async () => (await import("./DialogFrame.tsx")).DialogFrame);

const REACHES = ["pointerover", "pointerdown", "focusin"];
let isListening = false;

/** A button opens every dialog, so the frame is fetched when the reader reaches for one. */
function fetchEarly({ target }: Event) {
  if (!(target instanceof Element) || !target.closest("button")) return;
  frame.load().then(
    () => {
      for (const event of REACHES) document.removeEventListener(event, fetchEarly);
    },
    // Opening the dialog tries again, and handles a failure.
    () => undefined,
  );
}

/** One set of listeners for all the dialogs of the page, until the frame is here. */
function listenOnce() {
  if (isListening || frame.current) return;
  isListening = true;
  for (const event of REACHES) document.addEventListener(event, fetchEarly);
}

/**
 * A modal dialog (design-system.md §5): a bottom sheet on the phone, a centred panel on the
 * web. Focus stays inside it, Escape closes it, and focus returns to what opened it. A click
 * outside does not close it, so typed text is not lost.
 * Its frame, React Aria's modal, is not part of the page's first code. If it can't be loaded,
 * the dialog closes again, and the next press of the button tries anew.
 */
export function Dialog(props: DialogProps) {
  const { isOpen, onOpenChange } = props;
  const Frame = useLazyPart(frame, isOpen, () => {
    onOpenChange(false);
  });
  useEffect(listenOnce, []);
  return Frame && <Frame {...props} />;
}
