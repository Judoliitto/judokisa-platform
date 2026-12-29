// The fields of a profile. Which of them can be changed, and why the others can't, is the API's
// answer (fieldRights); only what was changed is sent, so a new read of the person keeps what
// the user typed.
import { useContext, useEffect, useRef, useState } from "react";
import { ActingFor, ActionBar, Avatar, Button, Notice, isoFromFinnishDate } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { useNavigate } from "react-router";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import {
  draftOf,
  fieldErrors,
  mayEdit,
  patchOf,
  type FieldErrors,
  type Person,
  type ProfileDraft,
} from "../../lib/profile";
import { SessionContext, readAccount } from "../../lib/session";
import { useTaskActionBar } from "../../lib/task-bar";
import { PersonFields } from "./PersonFields";
import { PublicProfile } from "./PublicProfile";
import { usePersonTexts } from "./person-texts";

type Failure = "invalid" | "stale" | "forbidden" | "adminRequired" | "other";

export function ProfileForm({
  person,
  isOwn,
  today,
  cancelHref,
  onPerson,
  reread,
}: {
  person: Person;
  isOwn: boolean;
  today: string;
  /** Where Peruuta goes: the same place as Back. */
  cancelHref: string;
  /** The person as saved, or "missing" or "hidden" when the user no longer sees them. */
  onPerson: (next: Person | "missing" | "hidden") => void;
  /** Reads the person again, e.g. after a refusal; null when that didn't give them. */
  reread: () => Promise<Person | null>;
}) {
  const t = useTranslations("profile");
  const navigate = useNavigate();
  const canEdit = person.fieldRights.some((right) => right.canEdit);
  const [edits, setEdits] = useState<Partial<ProfileDraft>>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  // The date field keeps its own text; a new number gives it the person's value again.
  const [dateKey, setDateKey] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const call = useAuthorized();
  const context = useContext(SessionContext);
  const draft = { ...draftOf(person), ...edits };
  const name = `${person.firstName} ${person.lastName}`;

  useEffect(() => {
    if (Object.keys(errors).length > 0) {
      form.current
        ?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid] input")
        ?.focus();
    }
  }, [errors]);
  // Save can be pressed far from the message, e.g. from the phone's bottom bar. A refused date
  // of birth is shown at its field instead.
  useEffect(() => {
    if (!saved && (!failure || failure === "invalid" || failure === "adminRequired")) return;
    // A live Notice fills in its text a moment after it appears (design-system.md §5).
    const timer = setTimeout(() => {
      outcome.current?.scrollIntoView({ block: "center" });
    }, 150);
    return () => {
      clearTimeout(timer);
    };
  }, [saved, failure]);
  useEffect(() => {
    if (failure === "adminRequired") {
      form.current?.querySelector<HTMLElement>('input[name="dateOfBirth"]')?.focus();
    }
  }, [failure]);

  function changeDraft(changes: Partial<ProfileDraft>) {
    setSaved(false);
    setEdits((before) => ({ ...before, ...changes }));
  }

  function typedDate(): string {
    const typed = form.current && new FormData(form.current).get("dateOfBirth");
    return typeof typed === "string" ? typed : "";
  }

  // The person again, keeping what was typed: an untouched date field takes the new value.
  async function refresh() {
    const untouched = typedDate() === draftOf(person).dateOfBirth;
    const next = await reread();
    if (next && untouched) setDateKey((key) => key + 1);
  }

  // The header's name and the account's person version follow one's own change.
  async function refreshSession() {
    const session = context?.session;
    if (!isOwn || !session) return;
    try {
      context.signedIn(await readAccount(session.accessToken));
    } catch {
      // The next restore of the session reads them.
    }
  }

  async function save() {
    if (pending) return;
    const typed = mayEdit(person, "dateOfBirth") ? { ...edits, dateOfBirth: typedDate() } : edits;
    const changes = patchOf(person, typed, isoFromFinnishDate);
    setSaved(false);
    setFailure(null);
    if ("errors" in changes) {
      setErrors(changes.errors);
      setFailure("invalid");
      return;
    }
    setErrors({});
    if (!changes.patch) {
      setEdits({});
      setSaved(true);
      return;
    }
    const patch = changes.patch;
    setPending(true);
    try {
      const {
        data: next,
        error,
        response,
      } = await call((headers) =>
        browserApi.PATCH("/persons/{personId}", {
          headers,
          params: { path: { personId: person.id }, header: { "If-Match": person.version } },
          body: patch,
        }),
      );
      if (response.status === 204) {
        onPerson("hidden");
      } else if (next) {
        setEdits({});
        setDateKey((key) => key + 1);
        setSaved(true);
        onPerson(next);
        await refreshSession();
      } else if (response.status === 404) {
        onPerson("missing");
      } else if (response.status === 412) {
        await refresh();
        setFailure("stale");
      } else if (response.status === 422) {
        setErrors(fieldErrors(error));
        setFailure("invalid");
      } else if (response.status === 403 && error?.code === "admin_required") {
        setFailure("adminRequired");
      } else if (response.status === 403) {
        await refresh();
        setFailure("forbidden");
      } else {
        setFailure("other");
      }
    } catch {
      setFailure("other");
    } finally {
      setPending(false);
    }
  }

  const { gradeName } = usePersonTexts();
  // Contact details and the registration defaults are left out for a caller who may not see them.
  const seesContact = person.phone !== undefined;
  const avatarError = errors.avatar && t(`errors.${errors.avatar}`);

  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-4 lg:w-1/2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {!isOwn && <ActingFor label={canEdit ? t("actingFor") : t("viewing")} name={name} />}
      <div className="flex items-center gap-4">
        <Avatar
          name={name}
          tone="solid"
          size="xl"
          avatar={person.avatar}
          avatarBelt={person.avatarBelt}
        />
        <p className="min-w-0 text-card-title font-extrabold italic">{name}</p>
      </div>
      {seesContact && <p className="text-meta text-muted">{t("intro")}</p>}

      <PublicProfile
        person={person}
        isOwn={isOwn}
        draft={draft}
        gradeName={gradeName(person.judoGrade ?? "")}
        avatarError={avatarError}
        onChange={changeDraft}
      />

      <PersonFields
        person={person}
        draft={draft}
        errors={errors}
        dateError={failure === "adminRequired" ? t("adminRequiredField") : undefined}
        dateKey={dateKey}
        isOwn={isOwn}
        today={today}
        onChange={changeDraft}
        onDateTyped={() => {
          setSaved(false);
        }}
      />

      <div ref={outcome} className="flex flex-col gap-4 empty:hidden">
        {failure && (
          <Notice tone="error" size="compact" isLive title={t("failed.title")}>
            {t(`failed.${failure}`)}
          </Notice>
        )}
        {saved && <Notice tone="info" size="compact" isLive title={t("saved")} />}
      </div>
      {canEdit && <SaveBar pending={pending} onCancel={() => void navigate(cancelHref)} />}
    </form>
  );
}

// Its own component: the bottom bar is put away only where there is something to save.
function SaveBar({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  const t = useTranslations("profile");
  useTaskActionBar();
  return (
    <ActionBar>
      <Button variant="secondary" onPress={onCancel}>
        {t("cancel")}
      </Button>
      <Button type="submit" isPending={pending}>
        {t("save")}
      </Button>
    </ActionBar>
  );
}
