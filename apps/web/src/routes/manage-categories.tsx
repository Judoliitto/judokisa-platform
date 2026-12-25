// The categories tab (F8-categories): the categories in competition order, and one editor at
// a time. Only competition.edit_settings changes them; others see the list (BR-CMP-014).
import { useEffect, useRef, useState } from "react";
import { Button, IconButton, Pencil, Plus, ReorderableList, Trash } from "@judokisa/ui";
import { data } from "react-router";
import { useTranslations } from "use-intl";
import { CategoryEditor, type Category } from "../components/categories/CategoryEditor";
import { CategoryLegend } from "../components/categories/CategoryLegend";
import { CategoryRow } from "../components/categories/CategoryRow";
import { DeleteCategory } from "../components/categories/DeleteCategory";
import { ConflictNotice } from "../components/ConflictNotice";
import { UnfinishedMove } from "../components/manage/UnfinishedMove";
import { browserApi } from "../lib/api";
import { webConfig } from "../lib/config.server";
import { useManagedCompetition, useVersionedSave } from "../lib/managed-competition";

export const handle = { manageTab: "categories" };

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

const NEW = "new";

export default function ManageCategories() {
  const t = useTranslations("manage.categories");
  const { competition, reload, hasChangedTab } = useManagedCompetition();
  const edit = competition.editRights.canEditSettings;
  const { save, conflict, pending, reloadAfterConflict } = useVersionedSave();
  const [editing, setEditing] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [order, setOrder] = useState<string[] | null>(null);
  const [message, setMessage] = useState<"saved" | "added" | "deleted" | null>(null);
  const [failure, setFailure] = useState<"denied" | "failed" | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);

  // Entries change on the Competitors tab and by registration: read the counts and locks anew.
  // Opened directly, the page has only just read them. Decided once, when the tab opens.
  const [isStale] = useState(hasChangedTab);
  useEffect(() => {
    if (isStale) void reload();
  }, [isStale, reload]);

  // Closing the editor returns the focus to the button that opened it.
  useEffect(() => {
    if (!returnTo || editing) return;
    const target = page.current?.querySelector<HTMLElement>(`[data-focus="${returnTo}"] button`);
    (target ?? page.current?.querySelector<HTMLElement>(`[data-focus="${NEW}"] button`))?.focus();
    setReturnTo(null);
  }, [editing, returnTo]);

  const saved = competition.categories;
  const categories = order
    ? order.flatMap((id) => saved.filter((category) => category.id === id))
    : saved;
  const entries = saved.reduce((sum, category) => sum + category.registeredCount, 0);
  const year = competition.startsOn.slice(0, 4);

  function open(id: string) {
    setMessage(null);
    setEditing(id);
  }

  function close(focus: string, done: typeof message = null) {
    setEditing(null);
    setReturnTo(focus);
    setMessage(done);
  }

  async function reorder(ids: string[]) {
    setOrder(ids);
    setMessage(null);
    setFailure(null);
    const result = await save((headers, ifMatch) =>
      browserApi.PUT("/competitions/{competitionId}/category-order", {
        headers,
        params: { path: { competitionId: competition.id }, header: { "If-Match": ifMatch } },
        body: { categoryIds: ids },
      }),
    );
    setOrder(null);
    if (result.outcome === "saved") setMessage("saved");
    else if (result.outcome === "denied") setFailure("denied");
    else if (result.outcome !== "conflict") setFailure("failed");
  }

  const editor = (category?: Category) => (
    <CategoryEditor
      key={`${category?.id ?? NEW} ${String(reloads)}`}
      category={category}
      onSaved={() => {
        close(category?.id ?? NEW, category ? "saved" : "added");
      }}
      onDeleted={() => {
        close(NEW, "deleted");
      }}
      onCancel={() => {
        close(category?.id ?? NEW);
      }}
      onReloaded={() => {
        setReloads((count) => count + 1);
      }}
    />
  );

  const items = categories.map((category) => ({
    id: category.id,
    name: category.code,
    content: <CategoryRow category={category} />,
    actions: (
      <>
        <span data-focus={category.id} className="flex">
          <IconButton
            label={t("edit", { code: category.code })}
            icon={Pencil}
            onPress={() => {
              open(category.id);
            }}
          />
        </span>
        <DeleteCategory
          category={category}
          onDeleted={() => {
            close(NEW, "deleted");
          }}
          onReloaded={() => {
            setReloads((count) => count + 1);
          }}
        >
          {(ask) => (
            <IconButton
              label={t("delete", { code: category.code })}
              icon={Trash}
              isDisabled={category.hasEntries}
              onPress={ask}
            />
          )}
        </DeleteCategory>
      </>
    ),
    ...(editing === category.id && { expanded: editor(category) }),
  }));

  return (
    <div
      ref={page}
      className="mx-auto flex max-w-page min-w-0 flex-col gap-5 px-4 py-8 hyphens-auto wrap-anywhere lg:px-10"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h2 className="min-w-0 font-display text-section font-extrabold text-navy-600 uppercase italic">
            {t("title")}
          </h2>
          <p className="text-meta font-semibold text-muted">
            {entries
              ? t("summaryEntries", { categories: saved.length, entries })
              : t("summaryDraft", { categories: saved.length })}
          </p>
        </div>
        {edit && (
          <span data-focus={NEW} className="flex">
            <Button
              isDisabled={editing === NEW}
              onPress={() => {
                open(NEW);
              }}
            >
              <Plus aria-hidden="true" className="size-5" />
              {t("add")}
            </Button>
          </span>
        )}
      </div>
      <UnfinishedMove />
      <p className="text-meta text-muted">
        {t(edit ? "help" : "ageHelp", { year })}
        {competition.status !== "draft" && competition.entryRights.canView && (
          <> {t("helpClasses")}</>
        )}
      </p>
      {edit && saved.some((category) => category.hasEntries) && (
        <p className="text-meta text-muted">{t("locked")}</p>
      )}
      <CategoryLegend />
      {conflict && (
        <ConflictNotice
          onReload={() => {
            void reloadAfterConflict();
          }}
        />
      )}
      {failure && (
        <p role="alert" className="text-error-fg">
          {t(`failures.${failure}`)}
        </p>
      )}
      <p role="status" className="text-meta font-semibold text-success-fg">
        {message ? t(message) : ""}
      </p>
      {saved.length === 0 && <p>{t("none")}</p>}
      {edit && saved.length > 0 && (
        <ReorderableList
          label={t("list")}
          items={items}
          isDisabled={pending}
          onReorder={(ids) => {
            void reorder(ids);
          }}
          labels={{
            moveUp: (code) => t("moveUp", { code }),
            moveDown: (code) => t("moveDown", { code }),
            moved: (code, position, count) => t("moved", { code, position, count }),
          }}
        />
      )}
      {!edit && saved.length > 0 && (
        <ul aria-label={t("list")} className="flex flex-col gap-3">
          {categories.map((category) => (
            <li key={category.id} className="rounded-sm border border-border px-3 py-2">
              <CategoryRow category={category} />
            </li>
          ))}
        </ul>
      )}
      {editing === NEW && editor()}
    </div>
  );
}
