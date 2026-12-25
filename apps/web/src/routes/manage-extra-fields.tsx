// The Lisäkentät tab (F8-extra-fields): the whole ordered list of the registration form's extra
// questions, saved at once with If-Match (openapi replaceExtraFields, BR-CMP-018). One field is
// edited at a time, in the editor below the list (see the pull request for how it differs from
// the mockup).
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  BilingualField,
  Button,
  Checkbox,
  Notice,
  RadioGroup,
  ReorderableList,
  StatusBadge,
} from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { ConflictNotice } from "../components/ConflictNotice";
import { SectionFrame } from "../components/settings/Section";
import { browserApi } from "../lib/api";
import {
  FIELD_TYPES,
  MAX_EXTRA_FIELDS,
  definitionsOf,
  draftFields,
  fieldProblems,
  keyFromLabel,
  newDraftField,
  nextUid,
  type DraftField,
  type DraftOption,
  type ExtraFieldType,
  type FieldProblem,
} from "../lib/extra-fields";
import { useVersionedSave, useManagedCompetition } from "../lib/managed-competition";
import type { ManagedCompetition, SaveResult } from "../lib/manage";

export const handle = { manageTab: "extraFields" };

type Outcome = "saved" | "invalid" | "denied" | "hasValues" | "failed";

function outcomeOf(result: SaveResult): Outcome | null {
  switch (result.outcome) {
    case "saved":
      return "saved";
    case "invalid":
      return "invalid";
    case "denied":
      return "denied";
    case "failed":
      return result.code === "extra_field_has_values" ? "hasValues" : "failed";
    case "conflict":
      return null;
  }
}

export default function ManageExtraFields() {
  const { competition } = useManagedCompetition();
  const { save, pending, conflict, reloadAfterConflict } = useVersionedSave();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  if (!competition.editRights.canEditSettings) {
    return <ExtraFieldsReadOnly competition={competition} />;
  }

  async function saveList(fields: DraftField[]) {
    const result = await save((headers, ifMatch) =>
      browserApi.PUT("/competitions/{competitionId}/extra-fields", {
        params: {
          path: { competitionId: competition.id },
          header: { "If-Match": ifMatch },
        },
        headers,
        body: { items: definitionsOf(fields) },
      }),
    );
    setOutcome(outcomeOf(result));
  }

  return (
    <ExtraFieldsEditor
      // A saved or reloaded competition starts the editor again from what the server holds.
      key={competition.version}
      competition={competition}
      pending={pending}
      conflict={conflict}
      outcome={outcome}
      onSave={saveList}
      onEdit={() => {
        setOutcome(null);
      }}
      onReloadAfterConflict={() => void reloadAfterConflict()}
    />
  );
}

/** The questions as they are, for those who may open the tab but not edit them (BR-CMP-014). */
function ExtraFieldsReadOnly({ competition }: { competition: ManagedCompetition }) {
  const t = useTranslations("manage.extraFields");
  const settings = useTranslations("manage.settings");
  const fields = draftFields(competition.extraFields);

  return (
    <div className="mx-auto flex max-w-page flex-col gap-8 px-4 py-8 lg:px-10">
      <SectionFrame id="lisakentat" title={t("heading")} note={settings("managerOnly")}>
        <p className="text-muted">{t("intro")}</p>
        {fields.length === 0 ? (
          <p>{t("empty")}</p>
        ) : (
          <ul aria-label={t("listLabel")} className="flex flex-col gap-3">
            {fields.map((field) => (
              <li key={field.uid} className="rounded-sm border border-border px-3 py-2">
                <FieldSummary field={field}>
                  {field.options.length > 0 && (
                    <span className="text-meta wrap-anywhere">
                      {t("options")}: {field.options.map((option) => option.fi).join(", ")}
                    </span>
                  )}
                </FieldSummary>
              </li>
            ))}
          </ul>
        )}
      </SectionFrame>
    </div>
  );
}

/** One question in the list: its texts, type and whether it is required. */
function FieldSummary({ field, children }: { field: DraftField; children?: ReactNode }) {
  const t = useTranslations("manage.extraFields");
  const typeLabel = t(`types.${field.type}` as "types.text");

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <span className="font-bold wrap-anywhere">{field.fi}</span>
      <span className="text-meta text-muted">
        {[field.en || null, typeLabel].filter(Boolean).join(" · ")}
      </span>
      {children}
      <StatusBadge tone="neutral" variant="chip">
        {field.required ? t("required") : t("optional")}
      </StatusBadge>
    </div>
  );
}

/** The focus target of the add button; the others are the fields' uids. */
const ADD = "add";

interface EditingField {
  working: DraftField;
}

function ExtraFieldsEditor({
  competition,
  pending,
  conflict,
  outcome,
  onSave,
  onEdit,
  onReloadAfterConflict,
}: {
  competition: ManagedCompetition;
  pending: boolean;
  conflict: boolean;
  outcome: Outcome | null;
  onSave: (fields: DraftField[]) => Promise<void>;
  onEdit: () => void;
  onReloadAfterConflict: () => void;
}) {
  const t = useTranslations("manage.extraFields");
  const [fields, setFields] = useState(() => draftFields(competition.extraFields));
  const [editing, setEditing] = useState<EditingField | null>(null);
  const [problems, setProblems] = useState<FieldProblem[]>([]);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const editingUid = editing?.working.uid;
  const editorHeadingId = useId();
  const page = useRef<HTMLDivElement>(null);
  // Where the focus goes once the button that was used is gone or out of reach.
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const full = fields.length >= MAX_EXTRA_FIELDS;

  // The editor's heading takes the focus when a field is opened, so a keyboard user is there.
  useEffect(() => {
    if (editingUid !== undefined) editorHeading.current?.focus();
  }, [editingUid]);

  useEffect(() => {
    if (returnTo === null) return;
    page.current?.querySelector<HTMLElement>(`[data-focus="${returnTo}"] button`)?.focus();
    setReturnTo(null);
  }, [returnTo]);

  function startEdit(field: DraftField) {
    onEdit();
    setProblems([]);
    setEditing({ working: { ...field, options: field.options.map((option) => ({ ...option })) } });
  }

  function addField() {
    onEdit();
    setProblems([]);
    setEditing({ working: newDraftField() });
  }

  function cancelEdit() {
    if (!editing) return;
    setProblems([]);
    setEditing(null);
    setReturnTo(editing.working.key === "" ? ADD : editing.working.uid);
  }

  function keepEdited() {
    if (!editing) return;
    const { working } = editing;
    const found = fieldProblems(working);
    setProblems(found);
    if (found.length > 0) return;
    setFields((previous) => {
      // A new field is the one without a key yet; its key comes from its label, unused here.
      if (working.key !== "") {
        return previous.map((field) => (field.uid === working.uid ? working : field));
      }
      const taken = new Set(previous.map((field) => field.key));
      return [...previous, { ...working, key: keyFromLabel(working.fi, taken) }];
    });
    setProblems([]);
    setEditing(null);
    // A new field that filled the list leaves the add button disabled.
    const adds = working.key === "";
    setReturnTo(adds && fields.length + 1 < MAX_EXTRA_FIELDS ? ADD : working.uid);
  }

  function removeField(uid: string) {
    onEdit();
    setFields((previous) => previous.filter((field) => field.uid !== uid));
    setReturnTo(ADD);
  }

  function reorder(ids: string[]) {
    onEdit();
    setFields((previous) =>
      ids.flatMap((id) => {
        const field = previous.find((each) => each.uid === id);
        return field ? [field] : [];
      }),
    );
  }

  const items = fields.map((field) => {
    return {
      id: field.uid,
      name: field.fi,
      content: <FieldSummary field={field} />,
      actions: (
        <div className="flex flex-wrap gap-2">
          <span data-focus={field.uid} className="flex">
            <Button
              variant="secondary"
              aria-label={t("editNamed", { name: field.fi })}
              isDisabled={pending || editing !== null}
              onPress={() => {
                startEdit(field);
              }}
            >
              {t("edit")}
            </Button>
          </span>
          <Button
            variant="secondary"
            aria-label={t("removeNamed", { name: field.fi })}
            isDisabled={pending || editing !== null}
            onPress={() => {
              removeField(field.uid);
            }}
          >
            {t("remove")}
          </Button>
        </div>
      ),
    };
  });

  return (
    <div ref={page} className="mx-auto flex max-w-page flex-col gap-8 px-4 py-8 lg:px-10">
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-section font-extrabold text-navy-600 uppercase italic">
          {t("heading")}{" "}
          <span className="text-meta font-body text-muted normal-case not-italic">
            {t("count", { count: fields.length })}
          </span>
        </h2>
        <p className="text-muted">{t("intro")}</p>
      </div>

      {fields.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <ReorderableList
          label={t("listLabel")}
          items={items}
          onReorder={reorder}
          isDisabled={pending}
          labels={{
            moveUp: (name) => t("moveUp", { name }),
            moveDown: (name) => t("moveDown", { name }),
            moved: (name, position, count) => t("moved", { name, position, count }),
          }}
        />
      )}

      {editing && (
        <FieldEditor
          headingRef={editorHeading}
          headingId={editorHeadingId}
          heading={editing.working.key === "" ? t("newField") : t("editField")}
          working={editing.working}
          problems={problems}
          onChange={(working) => {
            setEditing({ working });
          }}
          onDone={keepEdited}
          onCancel={cancelEdit}
        />
      )}

      {!editing && (
        <div data-focus={ADD} className="flex flex-col items-start">
          <Button
            variant="secondary"
            isDisabled={pending}
            disabledReason={full ? t("limitReached", { max: MAX_EXTRA_FIELDS }) : undefined}
            onPress={addField}
          >
            {t("add")}
          </Button>
        </div>
      )}

      <Notice tone="info" size="compact" title={t("notice.title")}>
        {t("notice.text")}
      </Notice>

      <div className="flex flex-col items-start gap-3">
        {conflict ? <ConflictNotice onReload={onReloadAfterConflict} /> : null}
        {outcome === "saved" && <p role="status">{t("saved")}</p>}
        {outcome && outcome !== "saved" && (
          <Notice tone="error" size="compact" title={t("errors.title")} isLive>
            {t(`errors.${outcome}`)}
          </Notice>
        )}
        <Button
          isDisabled={pending}
          disabledReason={editing ? t("finishEditingFirst") : undefined}
          onPress={() => void onSave(fields)}
        >
          {t("save")}
        </Button>
        <p className="text-meta text-muted">{t("saveHint")}</p>
      </div>
    </div>
  );
}

function FieldEditor({
  headingRef,
  headingId,
  heading,
  working,
  problems,
  onChange,
  onDone,
  onCancel,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  headingId: string;
  heading: string;
  working: DraftField;
  problems: FieldProblem[];
  onChange: (working: DraftField) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("manage.extraFields");
  const update = (change: Partial<DraftField>) => {
    onChange({ ...working, ...change });
  };
  const setOptions = (options: DraftOption[]) => {
    update({ options });
  };
  const updateOption = (uid: string, change: Partial<DraftOption>) => {
    setOptions(
      working.options.map((option) => (option.uid === uid ? { ...option, ...change } : option)),
    );
  };
  const hasProblem = (code: FieldProblem["code"], optionUid?: string) =>
    problems.some((problem) => problem.code === code && problem.optionUid === optionUid);
  const questionError = hasProblem("questionRequired") ? t("problems.questionRequired") : undefined;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-5 border-t border-line pt-6">
      <h3
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="font-bold text-navy-600 focus:outline-none"
      >
        {heading}
      </h3>

      <BilingualField
        label={t("question")}
        isRequired
        finnish={{
          name: "question",
          label: t("finnish"),
          value: working.fi,
          onChange: (fi) => {
            update({ fi });
          },
          errorMessage: questionError,
        }}
        english={{
          name: "questionEnglish",
          label: t("english"),
          value: working.en,
          onChange: (en) => {
            update({ en });
          },
        }}
        optionalText={t("optional")}
        missingHint={t("missingHint")}
      />

      <RadioGroup
        label={t("type")}
        variant="pills"
        name="type"
        value={working.type}
        onChange={(value) => {
          update({ type: value as ExtraFieldType });
        }}
        options={FIELD_TYPES.map((type) => ({
          value: type,
          label: t(`types.${type}` as "types.text"),
        }))}
      />

      {working.type === "select" && (
        <section aria-label={t("options")} className="flex flex-col gap-5">
          <h4 className="font-bold">{t("options")}</h4>
          {working.options.map((option, index) => (
            <div key={option.uid} className="flex flex-col items-start gap-3">
              <BilingualField
                label={t("optionLabel", { number: index + 1 })}
                finnish={{
                  name: `option-${option.uid}`,
                  label: t("finnish"),
                  value: option.fi,
                  onChange: (fi) => {
                    updateOption(option.uid, { fi });
                  },
                  errorMessage: hasProblem("optionRequired", option.uid)
                    ? t("problems.optionRequired")
                    : undefined,
                }}
                english={{
                  name: `option-${option.uid}-english`,
                  label: t("english"),
                  value: option.en,
                  onChange: (en) => {
                    updateOption(option.uid, { en });
                  },
                }}
                optionalText={t("optional")}
                missingHint={t("missingHint")}
              />
              <Button
                variant="secondary"
                aria-label={t("removeOptionNamed", { number: index + 1 })}
                onPress={() => {
                  setOptions(working.options.filter((each) => each.uid !== option.uid));
                }}
              >
                {t("removeOption")}
              </Button>
            </div>
          ))}
          <div>
            <Button
              variant="secondary"
              onPress={() => {
                setOptions([...working.options, { uid: nextUid("new-option-"), fi: "", en: "" }]);
              }}
            >
              {t("addOption")}
            </Button>
          </div>
        </section>
      )}

      <Checkbox
        label={t("required")}
        isSelected={working.required}
        onChange={(required) => {
          update({ required });
        }}
      />

      {problems.length > 0 && (
        <Notice tone="error" size="compact" title={t("problemsTitle")} isLive>
          <ul className="flex flex-col gap-1">
            {problems.map((problem) => (
              <li key={`${problem.code}-${problem.optionUid ?? ""}`}>
                {t(`problems.${problem.code}`)}
              </li>
            ))}
          </ul>
        </Notice>
      )}

      <div className="flex flex-wrap gap-3">
        <Button onPress={onDone}>{t("done")}</Button>
        <Button variant="secondary" onPress={onCancel}>
          {t("cancel")}
        </Button>
      </div>
    </section>
  );
}
