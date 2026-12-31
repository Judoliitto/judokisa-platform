import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { Dialog, type DialogTone } from "./Dialog.tsx";
import { TextArea } from "./TextArea.tsx";
import { TextField } from "./TextField.tsx";

export interface TypedConfirmation {
  /** What the user must type, e.g. the competition's name. Spaces at the ends don't count. */
  expected: string;
  /** The field's label, e.g. "Vahvista kirjoittamalla kilpailun nimi". */
  label: string;
  /** Says what to type, e.g. "Kirjoita täsmälleen: Rovaniemen Joulujudo 2026". */
  hint: string;
  /** The success mark, e.g. "Täsmää". */
  matchText: string;
}

export interface RequiredReason {
  /** The field's label, which says it is required, e.g. "Eston syy (pakollinen)". */
  label: string;
  /** What to write and who sees it. */
  hint: string;
  /** Said when the action is confirmed without a reason, e.g. "Kirjoita eston syy.". */
  missingText: string;
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  /** Called with false by Cancel, the close button and Escape. */
  onOpenChange: (isOpen: boolean) => void;
  title: string;
  closeLabel: string;
  cancelLabel: string;
  confirmLabel: string;
  /**
   * Does the action. The screen closes the dialog when it has succeeded. `reason` is what was
   * typed in the reason field, without the spaces at the ends; "" without the field.
   */
  onConfirm: (reason: string) => void;
  /** danger: a red edge and a red button, for what cannot be undone. */
  tone?: DialogTone;
  /** The confirm button's look, when it isn't the tone's: e.g. navy in a red-edged dialog. */
  confirmVariant?: "primary" | "danger";
  /** The action is under way: the button ignores further presses. */
  isPending?: boolean;
  /** Keyboard scroll target for long read-only content. */
  isContentFocusable?: boolean;
  /** The confirm button works only once this has been typed. */
  typed?: TypedConfirmation;
  /** A text the action needs: confirming without it says so and moves to the field. */
  reason?: RequiredReason;
  children: ReactNode;
}

/** Asks before an action (design-system.md §5). */
export function ConfirmDialog({ isOpen, onOpenChange, typed, ...props }: ConfirmDialogProps) {
  // Mounted only while open, so what was typed is gone the next time.
  return isOpen ? (
    <OpenConfirmDialog onOpenChange={onOpenChange} {...(typed && { typed })} {...props} />
  ) : null;
}

function OpenConfirmDialog({
  onOpenChange,
  cancelLabel,
  confirmLabel,
  onConfirm,
  tone = "default",
  confirmVariant = tone === "danger" ? "danger" : "primary",
  isPending = false,
  typed,
  reason,
  children,
  ...props
}: Omit<ConfirmDialogProps, "isOpen">) {
  const [text, setText] = useState("");
  const matches = typed === undefined || text.trim() === typed.expected.trim();
  const [reasonText, setReasonText] = useState("");
  // How many times the action was confirmed without the reason; 0 once something is typed.
  const [refused, setRefused] = useState(0);
  const reasonBox = useRef<HTMLTextAreaElement>(null);

  // After the error is on the field, so that it is read with it.
  useEffect(() => {
    if (refused > 0) reasonBox.current?.focus();
  }, [refused]);

  const confirm = () => {
    if (reason && reasonText.trim() === "") {
      setRefused((count) => count + 1);
      return;
    }
    onConfirm(reasonText.trim());
  };

  return (
    <Dialog
      {...props}
      isOpen
      onOpenChange={onOpenChange}
      tone={tone}
      role="alertdialog"
      actions={
        <>
          <Button
            variant="secondary"
            onPress={() => {
              onOpenChange(false);
            }}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={confirmVariant}
            isDisabled={!matches}
            isPending={isPending}
            onPress={confirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {reason && (
        <TextArea
          textAreaRef={reasonBox}
          label={reason.label}
          description={reason.hint}
          value={reasonText}
          onChange={(value) => {
            setReasonText(value);
            setRefused(0);
          }}
          isRequired
          validationBehavior="aria"
          {...(refused > 0 && { errorMessage: reason.missingText })}
        />
      )}
      {typed && (
        <TextField
          label={typed.label}
          description={typed.hint}
          value={text}
          onChange={setText}
          autoComplete="off"
          {...(matches && { successText: typed.matchText })}
        />
      )}
    </Dialog>
  );
}
