import { X } from "lucide-react";
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import { cx } from "./classes.ts";
import type { DialogProps } from "./Dialog.tsx";
import { IconButton } from "./IconButton.tsx";

/** What an open Dialog draws. Use Dialog, which loads this. */
export function DialogFrame({
  isOpen,
  onOpenChange,
  title,
  closeLabel,
  uppercaseTitle = false,
  tone = "default",
  role = "dialog",
  isContentFocusable = false,
  children,
  actions,
}: DialogProps) {
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      className="fixed inset-0 z-20 flex items-end justify-center bg-overlay lg:items-center"
    >
      <Modal
        className={cx(
          "flex max-h-dialog w-full flex-col overflow-auto rounded-t-lg bg-bg font-body text-body text-ink shadow-menu lg:w-dialog lg:rounded-sm lg:border-t-4",
          tone === "danger" ? "lg:border-error-fg" : "lg:border-navy-600",
        )}
      >
        {/* In a window at least 30rem high the content scrolls between the heading and the
            actions. In a lower one they would leave it almost no room, so the whole dialog
            scrolls (WCAG 1.4.10). */}
        <AriaDialog role={role} className="flex flex-col outline-hidden tall:min-h-0">
          <div className="flex items-start justify-between gap-3 px-5 pt-5 lg:px-6 lg:pt-6">
            <Heading
              slot="title"
              level={2}
              className={cx(
                "min-w-0 pt-2 text-card-title font-extrabold text-navy-600 italic",
                uppercaseTitle && "uppercase",
              )}
            >
              {title}
            </Heading>
            <IconButton
              label={closeLabel}
              icon={X}
              onPress={() => {
                onOpenChange(false);
              }}
            />
          </div>
          <div
            tabIndex={isContentFocusable ? 0 : undefined}
            className="flex flex-col gap-4 px-5 py-4 focus-visible:-outline-offset-2 tall:min-h-0 tall:overflow-auto lg:px-6"
          >
            {children}
          </div>
          {actions && (
            // A long word breaks inside its button with large text (BR-UI-008).
            <div className="flex flex-col-reverse gap-3 border-t border-line px-5 pt-4 pb-6 wrap-anywhere hyphens-auto lg:flex-row lg:justify-end lg:px-6">
              {actions}
            </div>
          )}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
