import { isDeepStrictEqual } from "node:util";
import type { AccountPrincipal } from "@judokisa/authz";
import { uuidv7Generator, type Clock, type TransactionRunner, type Tx } from "@judokisa/db";
import { capacityRaised, promoteWaitlisted } from "../registration/promotion.ts";
import type { Services } from "../route.ts";
import type { CategoryFields, CategoryPatch, ExtraField } from "./category-input.ts";
import {
  categoryCodeTaken,
  categoryHasEntries,
  categoryOrder,
  deleteCategoryRows,
  insertCategory,
  loadCategoryForEdit,
  replaceWeights,
  saveCategoryOrder,
  updateCategoryRow,
} from "./category-repository.ts";
import {
  loadExtraFieldRows,
  removedOptionsHaveValues,
  saveExtraFieldRows,
} from "./extra-field-repository.ts";
import { previousCreation, rememberCreation, replayWindow } from "./creation-repository.ts";
import {
  editCompetition,
  saveCompetitionEdit,
  type ManagedCompetition,
  type ManagementResult,
} from "./management.ts";
import { validWeights } from "./setup.ts";
import { nextUpdatedAt, version } from "./version.ts";

export class CategoryEditError extends Error {
  readonly reason:
    "category_has_entries" | "extra_field_has_values" | "invalid_value" | "duplicate_code";
  readonly field: string | undefined;
  constructor(reason: CategoryEditError["reason"], field?: string) {
    super(reason);
    this.reason = reason;
    this.field = field;
  }
}

interface Edit {
  actor: AccountPrincipal;
  ifMatch: string;
}

interface ParentEdit extends Edit {
  competitionId: string;
}

interface CategoryEdit extends Edit {
  categoryId: string;
}

type ManagedCategory = ManagedCompetition["categories"][number];
interface CategoryResponse {
  category: ManagedCategory;
  competitionVersion: string;
}

function categoryResponse(competition: ManagedCompetition, id: string): CategoryResponse {
  const category = competition.categories.find((row) => row.id === id);
  if (!category) throw new Error("Saved category missing");
  return { category, competitionVersion: competition.version };
}

async function validateCategory(
  tx: Tx,
  competitionId: string,
  id: string,
  category: CategoryFields,
) {
  const { entryType, minAge, maxAge, weightClasses } = category;
  if (minAge !== null && maxAge !== null && minAge > maxAge)
    throw new CategoryEditError("invalid_value", "maxAge");
  if (!validWeights(entryType, weightClasses))
    throw new CategoryEditError("invalid_value", "weightClasses");
  if (await categoryCodeTaken(tx, competitionId, category, id))
    throw new CategoryEditError("duplicate_code", "code");
}

export function addCategory(
  transactions: TransactionRunner,
  clock: Clock,
  edit: ParentEdit,
  category: CategoryFields,
  requestKey: string,
  requestBody: string,
) {
  const command = "category.create";
  const key = {
    actorAccountId: edit.actor.accountId,
    operation: command,
    key: requestKey,
  } as const;
  const request = JSON.stringify([edit.competitionId, requestBody]);
  return transactions.write(command, async (tx) => {
    const now = clock.now();
    const previous = await previousCreation(tx, key);
    if (previous && now.getTime() - previous.updated_at.getTime() < replayWindow) {
      if (previous.request_body !== request) return { outcome: "idempotency_key_reused" } as const;
      const response = JSON.parse(previous.response_body) as CategoryResponse;
      return { outcome: "created", ...response } as const;
    }

    const nextId = uuidv7Generator(clock);
    const id = nextId();
    const result = await saveCompetitionEdit(tx, clock, {
      ...edit,
      action: command,
      auditAction: "category_created",
      changesChildren: true,
      auditCategoryId: id,
      change: async (tx, now) => {
        await validateCategory(tx, edit.competitionId, id, category);
        await insertCategory(tx, edit.competitionId, id, category, now);
        await replaceWeights(tx, id, category.weightClasses, nextId);
        return { before: null, after: { ...category, competitionId: edit.competitionId } };
      },
    });
    if (result.outcome !== "ok") return result;
    const response = categoryResponse(result.competition, id);
    await rememberCreation(tx, key, nextId, previous?.id, request, JSON.stringify(response), now);
    return { outcome: "created", ...response } as const;
  });
}

function editableFields(current: CategoryFields): CategoryFields {
  const { entryType, code, name, minAge, maxAge, gender, maxEntries, weightClasses } = current;
  return { entryType, code, name, minAge, maxAge, gender, maxEntries, weightClasses };
}

export function changeCategory(
  transactions: TransactionRunner,
  clock: Clock,
  edit: CategoryEdit,
  patch: CategoryPatch | null,
  notifications: Services["notifications"],
): Promise<ManagementResult> {
  const action = patch === null ? "category.delete" : "category.update";
  const { categoryId, actor, ifMatch } = edit;
  return transactions.write(action, async (tx) => {
    const current = await loadCategoryForEdit(tx, categoryId);
    if (!current) return { outcome: "not_found" };
    const etag = version(current.updatedAt);
    if (etag !== ifMatch) return { outcome: "version_mismatch", etag };

    const fields = editableFields(current);
    return saveCompetitionEdit(tx, clock, {
      action,
      competitionId: current.competitionId,
      ifMatch: version(current.competitionUpdatedAt),
      auditAction: patch === null ? "category_deleted" : "category_changed",
      changesChildren: true,
      auditCategoryId: categoryId,
      actor,
      change: async (tx, now) => {
        if (patch === null) {
          if (await categoryHasEntries(tx, categoryId))
            throw new CategoryEditError("category_has_entries");
          await deleteCategoryRows(tx, categoryId);
          return { before: { ...fields, competitionId: current.competitionId }, after: null };
        }

        const next = { ...fields, ...patch };
        await validateCategory(tx, current.competitionId, categoryId, next);
        const weightChange = !isDeepStrictEqual(fields.weightClasses, next.weightClasses);
        if (weightChange) {
          const removed = fields.weightClasses.filter(
            (label) => !next.weightClasses.includes(label),
          );
          if (removed.length && (await categoryHasEntries(tx, categoryId, removed)))
            throw new CategoryEditError("category_has_entries");
        }
        // Entry eligibility is derived on read from the current ages and gender (domain-model §5).
        await updateCategoryRow(tx, categoryId, next, nextUpdatedAt(current.updatedAt, now));
        if (weightChange)
          await replaceWeights(tx, categoryId, next.weightClasses, uuidv7Generator(clock));
        if (capacityRaised(fields.maxEntries, next.maxEntries))
          await promoteWaitlisted(tx, notifications, {
            competitionId: current.competitionId,
            actorAccountId: actor.accountId,
            now,
          });
        const changed = (Object.keys(patch) as (keyof CategoryPatch)[]).filter(
          (field) => !isDeepStrictEqual(fields[field], next[field]),
        );
        return {
          before: Object.fromEntries(changed.map((field) => [field, fields[field]])),
          after: Object.fromEntries(changed.map((field) => [field, next[field]])),
        };
      },
    });
  });
}

export function reorderCategories(
  transactions: TransactionRunner,
  clock: Clock,
  edit: ParentEdit,
  categoryIds: string[],
) {
  return editCompetition(transactions, clock, {
    ...edit,
    action: "category.reorder",
    auditAction: "categories_reordered",
    changesChildren: true,
    change: async (tx) => {
      const current = await categoryOrder(tx, edit.competitionId);
      const positions = new Map(current.map(({ id, position }) => [id, position]));
      if (categoryIds.length !== current.length || categoryIds.some((id) => !positions.has(id)))
        throw new CategoryEditError("invalid_value", "categoryIds");
      const next = categoryIds.map((id, i) => ({ id, position: i + 1 }));
      const changed = next.filter(({ id, position }) => positions.get(id) !== position);
      // Leave space for the competition revision and the audit row in the same transaction.
      if (changed.length > 2998) throw new CategoryEditError("invalid_value", "categoryIds");
      await saveCategoryOrder(tx, changed);
      return { before: { categoryIds: current.map(({ id }) => id) }, after: { categoryIds } };
    },
  });
}

export function replaceExtraFields(
  transactions: TransactionRunner,
  clock: Clock,
  edit: ParentEdit,
  fields: ExtraField[],
) {
  return editCompetition(transactions, clock, {
    ...edit,
    action: "competition.replace_extra_fields",
    auditAction: "extra_fields_replaced",
    changesChildren: true,
    change: async (tx, now) => {
      const current = await loadExtraFieldRows(tx, edit.competitionId);
      const byKey = new Map(current.map((row) => [row.field.key, row]));
      const nextByKey = new Map(fields.map((field) => [field.key, field]));
      const removed = current.filter(({ field }) => !nextByKey.has(field.key));
      if (
        current.some(
          ({ field, hasValues }) => hasValues && nextByKey.get(field.key)?.type !== field.type,
        )
      )
        throw new CategoryEditError("extra_field_has_values");

      const removedOptions = current.flatMap(({ id, field, hasValues }) => {
        const next = nextByKey.get(field.key);
        if (!next || !hasValues || !field.options) return [];
        const labels = new Set(next.options?.map(({ fi }) => fi));
        const options = field.options.map(({ fi }) => fi).filter((fi) => !labels.has(fi));
        return options.length ? [{ id, options }] : [];
      });
      if (await removedOptionsHaveValues(tx, removedOptions))
        throw new CategoryEditError("extra_field_has_values");

      const nextId = uuidv7Generator(clock);
      const updates = fields.flatMap((field, index) => {
        const old = byKey.get(field.key);
        const position = index + 1;
        if (old?.position === position && isDeepStrictEqual(old.field, field)) return [];
        return [{ id: old?.id ?? nextId(), field, position, isNew: old === undefined }];
      });
      await saveExtraFieldRows(
        tx,
        edit.competitionId,
        updates,
        removed.map(({ id }) => id),
        now,
      );
      return {
        before: { extraFields: current.map(({ field }) => field) },
        after: { extraFields: fields },
      };
    },
  });
}
