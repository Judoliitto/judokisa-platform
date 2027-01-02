import { useId, type ReactNode } from "react";
import { Button } from "./Button.tsx";
import { cx } from "./classes.ts";
import { ReadOnlyNote } from "./ReadOnlyField.tsx";
import { StatusBadge } from "./StatusBadge.tsx";

/** The roles that a person has or can be given, or that there are (design-system.md §5). */
export function RoleList({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col border-t border-line">{children}</ul>;
}

export interface RoleInfoProps {
  /** The role's name, e.g. "Komissio". */
  name: string;
  /** What the role allows. */
  description: string;
}

function RoleText({ name, description }: RoleInfoProps) {
  return (
    <>
      <p className="font-bold">{name}</p>
      <p className="text-meta text-muted">{description}</p>
    </>
  );
}

/** One role where it is only explained: its name and what it allows. */
export function RoleInfo(props: RoleInfoProps) {
  return (
    <li className="border-b border-line py-3 wrap-anywhere hyphens-auto">
      <RoleText {...props} />
    </li>
  );
}

export interface RoleRowProps extends RoleInfoProps {
  /** Set when the person holds the role: the words, e.g. "Myönnetty 1.9.2026". */
  granted?: string | undefined;
  /** The button's text, e.g. "Myönnä" or "Poista". */
  actionLabel: string;
  /** The button's accessible name, which starts with its text and names the role. */
  actionName: string;
  onAction: () => void;
  /** Why the button can't be used on this row: shown under the row and read with the button. */
  lockedReason?: string | undefined;
  /** The button can't be used, for a reason shown elsewhere: give its element's ID. */
  disabledBy?: string | undefined;
}

/**
 * One role: its name, what it allows and the button that grants or removes it. A held role is
 * told by words as well as by the tint and the edge (BR-UI-009). The button stays the same
 * element when the role is granted or removed, so focus returns to it from a dialog.
 */
export function RoleRow({
  name,
  description,
  granted,
  actionLabel,
  actionName,
  onAction,
  lockedReason,
  disabledBy,
}: RoleRowProps) {
  const reasonId = useId();
  const describedBy = lockedReason !== undefined ? reasonId : disabledBy;
  return (
    <li
      className={cx(
        "flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line py-3",
        granted !== undefined && "bg-sky-50 pr-3 pl-4 shadow-current",
      )}
    >
      <div className="flex min-w-0 flex-1 basis-line-part flex-col items-start wrap-anywhere hyphens-auto">
        <RoleText name={name} description={description} />
        {granted !== undefined && <StatusBadge tone="success">{granted}</StatusBadge>}
      </div>
      <Button
        variant="secondary"
        aria-label={actionName}
        onPress={onAction}
        isDisabled={describedBy !== undefined}
        {...(describedBy !== undefined && { "aria-describedby": describedBy })}
      >
        {actionLabel}
      </Button>
      {lockedReason !== undefined && (
        <div id={reasonId} className="basis-full">
          <ReadOnlyNote>{lockedReason}</ReadOnlyNote>
        </div>
      )}
    </li>
  );
}
