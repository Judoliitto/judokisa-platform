// One section of the settings page, saved on its own with the operation that owns its
// fields (BR-CMP-014), or shown read-only.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, ReadOnlyNote } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useManagedCompetition, useVersionedSave } from "../../lib/managed-competition";
import { changedFields, issueErrors, reader, type FieldErrors } from "../../lib/settings-form";
import { ConflictNotice } from "../ConflictNotice";

export function SectionFrame({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: string | undefined;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={`${id}-heading`}
      className="flex flex-col gap-5 border-b border-line pb-8 last:border-b-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`${id}-heading`}
          className="min-w-0 font-display text-section font-extrabold wrap-anywhere text-navy-600 uppercase italic"
        >
          {title}
        </h2>
        {note && <ReadOnlyNote>{note}</ReadOnlyNote>}
      </div>
      {children}
    </section>
  );
}

export interface EditSectionProps {
  id: string;
  title: string;
  kind: "settings" | "logistics";
  /** The section's values from the competition; the fields start again when they change. */
  values: unknown;
  /** The typed values as API fields. */
  read: (form: ReturnType<typeof reader>) => object;
  children: (errors: FieldErrors) => ReactNode;
}

export function EditSection({ id, title, kind, values, read, children }: EditSectionProps) {
  const t = useTranslations("manage.settings");
  const { competition } = useManagedCompetition();
  const { save, pending, conflict, reloadAfterConflict } = useVersionedSave();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<"saved" | "denied" | "failed" | "tatami" | null>(null);
  const [reloads, setReloads] = useState(0);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const invalid = form.current?.querySelector<HTMLElement>("[aria-invalid=true]");
    const target = invalid?.matches("input, select, textarea")
      ? invalid
      : invalid?.querySelector<HTMLElement>("input, select, textarea");
    target?.focus();
  }, [errors]);

  async function submit(data: FormData) {
    if (pending) return;
    const typed = reader(data);
    const fields = read(typed);
    setMessage(null);
    setErrors(typed.errors);
    if (Object.keys(typed.errors).length) return;
    const body = changedFields(competition, fields);
    if (Object.keys(body).length === 0) {
      setMessage("saved");
      return;
    }
    const result = await save((headers, ifMatch) => {
      const options = {
        headers,
        params: {
          path: { competitionId: competition.id },
          header: { "If-Match": ifMatch },
        },
        body,
      };
      return kind === "settings"
        ? browserApi.PATCH("/competitions/{competitionId}/settings", options)
        : browserApi.PATCH("/competitions/{competitionId}/logistics", options);
    });
    if (result.outcome === "saved") setMessage("saved");
    else if (result.outcome === "invalid") setErrors(issueErrors(result.issues));
    else if (result.outcome === "denied") setMessage("denied");
    else if (result.outcome === "failed") {
      setMessage(result.code === "tatami_has_stream" ? "tatami" : "failed");
    }
  }

  return (
    <SectionFrame id={id} title={title}>
      {conflict && (
        <ConflictNotice
          onReload={() => {
            void reloadAfterConflict().then(() => {
              setReloads((count) => count + 1);
              setErrors({});
            });
          }}
        />
      )}
      <form
        ref={form}
        noValidate
        className="flex flex-col gap-5"
        onChange={() => {
          setMessage(null);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          void submit(new FormData(event.currentTarget));
        }}
      >
        <div key={`${String(reloads)} ${JSON.stringify(values)}`} className="flex flex-col gap-5">
          {children(errors)}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" aria-describedby={`${id}-heading`}>
            {t("save")}
          </Button>
          <p role="status" className="text-meta font-semibold text-success-fg">
            {message === "saved" ? t("saved") : ""}
          </p>
        </div>
        {message && message !== "saved" && (
          <p role="alert" className="text-error-fg">
            {t(`failures.${message}`)}
          </p>
        )}
      </form>
    </SectionFrame>
  );
}
