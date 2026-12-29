// The person's details and their editing (features/admin.md BR-ADM-005 to BR-ADM-007). Which
// fields can be changed is the API's answer (fieldRights), and only what was changed is sent.
import { useContext, useEffect, useRef, useState } from "react";
import { ActionBar, Button, Notice, Pencil, ReadOnlyField, isoFromFinnishDate } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { ageChange, type AgeChange, type UserPage } from "../../lib/admin-person";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import {
  draftOf,
  fieldErrors,
  patchOf,
  type FieldErrors,
  type Person,
  type PersonPatch,
  type ProfileDraft,
} from "../../lib/profile";
import { SessionContext, readAccount } from "../../lib/session";
import { useTaskActionBar } from "../../lib/task-bar";
import { ConflictNotice } from "../ConflictNotice";
import { PersonFields } from "../profile/PersonFields";
import { ProfileSection } from "../profile/ProfileSection";
import { PublicProfile } from "../profile/PublicProfile";
import { usePersonTexts } from "../profile/person-texts";
import { AdminSection } from "./AdminSection";
import { AgeChangeDialog } from "./AgeChangeDialog";

const LAYOUT = { headingLevel: 3, isWide: true } as const;
const EARLIEST_BIRTH = "1900-01-01";

interface DetailsProps {
  page: UserPage;
  today: string;
  /** The API no longer gives the person: the role is gone, or the person is. */
  onLost: () => void;
  onSaved: (person: Person, isDateChanged: boolean) => Promise<void>;
  /** Reads what is saved now; false when that failed. */
  onReload: () => Promise<boolean>;
}

export function PersonDetails(props: DetailsProps) {
  const { page, today, onSaved, onReload } = props;
  const t = useTranslations("admin.person.details");
  const [mode, setMode] = useState<"view" | "edit" | "saved">("view");
  // Counts the edits begun, so that loading the saved details starts from an empty form.
  const [edit, setEdit] = useState(0);
  const section = useRef<HTMLDivElement>(null);
  const isEditing = mode === "edit";
  const wasEditing = useRef(false);

  // The control that had the focus is gone after each change of mode.
  useEffect(() => {
    if (isEditing) section.current?.querySelector<HTMLElement>("form input")?.focus();
    else if (wasEditing.current) {
      section.current?.querySelector<HTMLElement>("[data-edit] button")?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing, edit]);

  return (
    <div ref={section}>
      <AdminSection
        title={t("title")}
        action={
          !isEditing && (
            <span data-edit="" className="font-body text-body font-regular normal-case not-italic">
              <Button
                variant="secondary"
                onPress={() => {
                  setMode("edit");
                }}
              >
                <Pencil aria-hidden="true" className="size-5" />
                {t("edit")}
              </Button>
            </span>
          )
        }
      >
        {mode === "saved" && <Notice tone="info" size="compact" title={t("saved")} isLive />}
        {isEditing ? (
          <EditForm
            key={edit}
            {...props}
            onCancel={() => {
              setMode("view");
            }}
            onSaved={async (person, isDateChanged) => {
              await onSaved(person, isDateChanged);
              setMode("saved");
            }}
            onReload={async () => {
              const done = await onReload();
              if (done) setEdit((count) => count + 1);
              return done;
            }}
          />
        ) : (
          <Values page={page} today={today} />
        )}
      </AdminSection>
    </div>
  );
}

function useEmailLabel({ account }: UserPage) {
  const t = useTranslations("admin.person.details");
  return account ? t("signInEmail") : undefined;
}

function Values({ page, today }: { page: UserPage; today: string }) {
  const { person, isMe } = page;
  const profile = useTranslations("profile");
  const avatars = useTranslations("avatar.names");
  const emailLabel = useEmailLabel(page);
  return (
    <div className="flex flex-col gap-6">
      <PersonFields
        person={person}
        draft={draftOf(person)}
        isOwn={isMe}
        today={today}
        isReadOnly
        layout={LAYOUT}
        emailLabel={emailLabel}
      />
      <ProfileSection {...LAYOUT} title={profile("sections.visibility")}>
        <ReadOnlyField
          label={profile("publicPage.label")}
          value={profile(person.publicPageVisible ? "publicPage.on" : "publicPage.off")}
          emptyText={profile("notSet")}
        />
        <ReadOnlyField
          label={profile("sections.avatar")}
          value={person.avatar ? avatars(person.avatar) : profile("avatarChoice.initials")}
          emptyText={profile("notSet")}
        />
      </ProfileSection>
    </div>
  );
}

type Failure = "invalid" | "conflict" | "reloadFailed" | "forbidden" | "ownDate" | "other";

function EditForm({
  page,
  today,
  onCancel,
  onLost,
  onSaved,
  onReload,
}: DetailsProps & { onCancel: () => void }) {
  const { person, isMe } = page;
  const t = useTranslations("admin.person.details");
  const profile = useTranslations("profile");
  const { gradeName } = usePersonTexts();
  const emailLabel = useEmailLabel(page);
  const call = useAuthorized();
  const context = useContext(SessionContext);
  const [edits, setEdits] = useState<Partial<ProfileDraft>>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  const [asked, setAsked] = useState<{ patch: PersonPatch; date: string; change: AgeChange }>();
  const form = useRef<HTMLFormElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const draft = { ...draftOf(person), ...edits };
  useTaskActionBar();

  useEffect(() => {
    if (failure === "invalid") {
      form.current
        ?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid] input")
        ?.focus();
    } else if (failure === "ownDate") {
      form.current?.querySelector<HTMLElement>('input[name="dateOfBirth"]')?.focus();
    } else if (failure) {
      // A live Notice fills in its text a moment after it appears (design-system.md §5).
      const timer = setTimeout(() => {
        outcome.current?.scrollIntoView({ block: "center" });
      }, 150);
      return () => {
        clearTimeout(timer);
      };
    }
    return undefined;
  }, [failure, errors]);

  function submit() {
    if (pending) return;
    const typed = form.current && new FormData(form.current).get("dateOfBirth");
    const all = typeof typed === "string" ? { ...edits, dateOfBirth: typed } : edits;
    const changes = patchOf(person, all, isoFromFinnishDate);
    const date = "patch" in changes ? changes.patch?.dateOfBirth : undefined;
    // Before the dialog: it has nothing to say about a day that nobody can be born on.
    const isImpossible = date && (date > today || date < EARLIEST_BIRTH);
    if ("errors" in changes || isImpossible) {
      setErrors("errors" in changes ? changes.errors : { dateOfBirth: "out_of_range" });
      setFailure("invalid");
      return;
    }
    setErrors({});
    setFailure(null);
    const { patch } = changes;
    if (!patch) {
      onCancel();
      return;
    }
    // One's own change across 13 or 18 is refused by the API (BR-ID-025).
    const change = date && !isMe ? ageChange(page, date, today) : null;
    if (date && change) setAsked({ patch, date, change });
    else void save(patch);
  }

  async function save(patch: PersonPatch) {
    setPending(true);
    try {
      const { data, error, response } = await call((headers) =>
        browserApi.PATCH("/persons/{personId}", {
          headers,
          params: { path: { personId: person.id }, header: { "If-Match": person.version } },
          body: patch,
        }),
      );
      if (data) {
        await refreshSession();
        await onSaved(data, patch.dateOfBirth !== undefined);
        return;
      }
      if (response.status === 404) {
        onLost();
        return;
      }
      if (response.status === 412) setFailure("conflict");
      else if (response.status === 422) {
        setErrors(fieldErrors(error));
        setFailure("invalid");
      } else if (response.status === 403) {
        setFailure(error?.code === "admin_required" ? "ownDate" : "forbidden");
      } else setFailure("other");
    } catch {
      setFailure("other");
    }
    setAsked(undefined);
    setPending(false);
  }

  // The header's name follows one's own change.
  async function refreshSession() {
    const session = context?.session;
    if (!isMe || !session) return;
    try {
      context.signedIn(await readAccount(session.accessToken));
    } catch {
      // The next restore of the session reads it.
    }
  }

  async function reload() {
    setPending(true);
    if (await onReload()) return;
    setFailure("reloadFailed");
    setPending(false);
  }

  const change = (changes: Partial<ProfileDraft>) => {
    setEdits((before) => ({ ...before, ...changes }));
  };

  return (
    <form
      ref={form}
      method="post"
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <PersonFields
        person={person}
        draft={draft}
        errors={errors}
        dateError={failure === "ownDate" ? t("ownDate") : undefined}
        dateHint={isMe ? undefined : t("dateHint")}
        isOwn={isMe}
        today={today}
        layout={LAYOUT}
        emailLabel={emailLabel}
        onChange={change}
      />
      <PublicProfile
        person={person}
        isOwn={isMe}
        draft={draft}
        gradeName={gradeName(person.judoGrade ?? "")}
        avatarError={errors.avatar && profile(`errors.${errors.avatar}`)}
        headingLevel={3}
        onChange={change}
      />
      <div ref={outcome} className="flex flex-col gap-4 empty:hidden">
        {failure === "conflict" || failure === "reloadFailed" ? (
          <>
            <ConflictNotice onReload={() => void reload()} />
            {failure === "reloadFailed" && (
              <Notice tone="error" size="compact" title={profile("loadFailed")} isLive />
            )}
          </>
        ) : (
          failure && (
            <Notice tone="error" size="compact" title={profile("failed.title")} isLive>
              {failure === "ownDate" ? t("ownDate") : profile(`failed.${failure}`)}
            </Notice>
          )
        )}
      </div>
      <ActionBar>
        <Button variant="secondary" onPress={onCancel}>
          {profile("cancel")}
        </Button>
        <Button type="submit" isPending={pending}>
          {profile("save")}
        </Button>
      </ActionBar>
      {asked && (
        <AgeChangeDialog
          page={page}
          next={asked.date}
          change={asked.change}
          today={today}
          isPending={pending}
          onCancel={() => {
            setAsked(undefined);
          }}
          onConfirm={() => void save(asked.patch)}
        />
      )}
    </form>
  );
}
