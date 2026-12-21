import { useState, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { Dialog, type DialogTone } from "./Dialog.tsx";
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

export interface ConfirmDialogProps {
  isOpen: boolean;
  /** Called with false by Cancel, the close button and Escape. */
  onOpenChange: (isOpen: boolean) => void;
  title: string;
  closeLabel: string;
  cancelLabel: string;
  confirmLabel: string;
  /** Does the action. The screen closes the dialog when it has succeeded. */
  onConfirm: () => void;
  /** danger: a red edge and a red button, for what cannot be undone. */
  tone?: DialogTone;
  /** The action is under way: the button ignores further presses. */
  isPending?: boolean;
  /** The confirm button works only once this has been typed. */
  typed?: TypedConfirmation;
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
  isPending = false,
  typed,
  children,
  ...props
}: Omit<ConfirmDialogProps, "isOpen">) {
  const [text, setText] = useState("");
  const matches = typed === undefined || text.trim() === typed.expected.trim();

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
            variant={tone === "danger" ? "danger" : "primary"}
            isDisabled={!matches}
            isPending={isPending}
            onPress={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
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
