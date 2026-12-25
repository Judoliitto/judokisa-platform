// Deleting a category, with a question first (BR-CMP-017). Takes the category's version.
import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useManagedCompetition, useVersionedSave } from "../../lib/managed-competition";
import { ConflictNotice } from "../ConflictNotice";
import type { Category } from "./CategoryEditor";

export interface DeleteCategoryProps {
  category: Category;
  onDeleted: () => void;
  onReloaded: () => void;
  /** The button that asks to delete; `open` opens the question. */
  children: (open: () => void) => ReactNode;
}

export function DeleteCategory(props: DeleteCategoryProps) {
  const { category, onDeleted, onReloaded, children } = props;
  const t = useTranslations("manage.categories");
  const { save, pending, conflict, reloadAfterConflict } = useVersionedSave();
  const { reload } = useManagedCompetition();
  const [isOpen, setOpen] = useState(false);
  const [failure, setFailure] = useState<"denied" | "failed" | "entries" | null>(null);

  async function remove() {
    if (pending) return;
    setFailure(null);
    const result = await save((headers) =>
      browserApi.DELETE("/categories/{categoryId}", {
        headers,
        params: { path: { categoryId: category.id }, header: { "If-Match": category.version } },
      }),
    );
    setOpen(false);
    if (result.outcome === "saved") onDeleted();
    else if (result.outcome === "denied") setFailure("denied");
    else if (result.outcome === "failed") {
      setFailure(result.code === "category_has_entries" ? "entries" : "failed");
      // An entry arrived meanwhile: read the counts and locks again.
      if (result.code === "category_has_entries") await reload();
    }
  }

  return (
    <>
      {conflict && (
        <ConflictNotice
          onReload={() => {
            void reloadAfterConflict().then(onReloaded);
          }}
        />
      )}
      {failure && (
        <p role="alert" className="w-full text-error-fg">
          {t(`failures.${failure}`)}
        </p>
      )}
      {children(() => {
        setOpen(true);
      })}
      <ConfirmDialog
        isOpen={isOpen}
        onOpenChange={setOpen}
        title={t("confirm.title", { code: category.code })}
        closeLabel={t("confirm.close")}
        cancelLabel={t("cancel")}
        confirmLabel={t("confirm.confirm")}
        tone="danger"
        isPending={pending}
        onConfirm={() => {
          void remove();
        }}
      >
        <p>{t("confirm.text")}</p>
      </ConfirmDialog>
    </>
  );
}
