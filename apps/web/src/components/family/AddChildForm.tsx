// The "Add child" form (features/delegations.md §5). The user doesn't choose between creating a
// child and asking for one who exists: the API matches and answers which it was. One
// Idempotency-Key is kept per filled-in form, until it succeeds or the data changes.
import { useEffect, useRef, useState } from "react";
import {
  ActionBar,
  Button,
  DateField,
  Link,
  Notice,
  RadioGroup,
  Select,
  TextField,
  isoFromFinnishDate,
} from "@judokisa/ui";
import { useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import {
  addedChild,
  childRefusal,
  keyFor,
  newChild,
  type ChildDraft,
  type ChildErrors,
  type ChildFailure,
  type ChildField,
  type SentKey,
} from "../../lib/add-child";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { CLUB_PAGE_SIZE, listAllClubs } from "../../lib/clubs";
import { useFamilyState } from "../../lib/family-state";
import { myPeoplePath } from "../../lib/my-people";
import { useTaskActionBar } from "../../lib/task-bar";

const GENDERS = ["man", "woman", "unspecified"] as const;

export function AddChildForm({
  accountId,
  today,
  returnPath,
}: {
  accountId: string;
  today: string;
  returnPath: string;
}) {
  const t = useTranslations("addChild");
  const dateField = useTranslations("dateField");
  const locale = useLocale();
  const call = useAuthorized();
  const navigate = useNavigate();
  const carried = useFamilyState();
  const chosen = carried?.chosen ?? [];
  useTaskActionBar();
  const [draft, setDraft] = useState<Omit<ChildDraft, "dateOfBirth">>({
    firstName: "",
    lastName: "",
    gender: "",
    clubId: "",
  });
  const [errors, setErrors] = useState<ChildErrors>({});
  const [failure, setFailure] = useState<{ kind: ChildFailure; name: string } | null>(null);
  const [pending, setPending] = useState(false);
  const clubs = useClubs();
  const sent = useRef<SentKey | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const outcome = useRef<HTMLDivElement>(null);

  useEffect(() => {
    form.current
      ?.querySelector<HTMLElement>(
        "[aria-invalid=true], [data-invalid] input, [data-invalid] select",
      )
      ?.focus();
  }, [errors]);
  useEffect(() => {
    if (!failure) return;
    // A live Notice fills in its text a moment after it appears (design-system.md §5).
    const timer = setTimeout(() => {
      outcome.current?.scrollIntoView({ block: "center" });
    }, 150);
    return () => {
      clearTimeout(timer);
    };
  }, [failure]);

  function change(field: Exclude<ChildField, "dateOfBirth">, value: string) {
    setDraft((before) => ({ ...before, [field]: value }));
  }

  async function save() {
    if (pending || !form.current) return;
    setFailure(null);
    // The date field keeps its own text.
    const date = new FormData(form.current).get("dateOfBirth");
    const child = newChild(
      { ...draft, dateOfBirth: typeof date === "string" ? date : "" },
      isoFromFinnishDate,
    );
    if ("errors" in child) {
      setErrors(child.errors);
      return;
    }
    setErrors({});
    const request = keyFor(sent.current, child.body, () => crypto.randomUUID());
    sent.current = request;
    const name = `${child.body.firstName} ${child.body.lastName}`;
    setPending(true);
    try {
      const {
        data: result,
        error,
        response,
      } = await call((headers) =>
        browserApi.POST("/me/people", {
          headers,
          params: { header: { "Idempotency-Key": request.key } },
          body: child.body,
        }),
      );
      if (result) {
        await navigate(returnPath, {
          replace: true,
          state: addedChild(accountId, result, chosen),
        });
        return;
      }
      const refusal = childRefusal(response.status, error);
      if ("errors" in refusal) {
        setErrors(refusal.errors);
        if (refusal.errors.clubId) clubs.reload();
      } else {
        // What the key was used for is over: sending again is a new request.
        if (refusal.failure === "ended") sent.current = null;
        setFailure({ kind: refusal.failure, name });
      }
    } catch {
      setFailure({ kind: "other", name });
    } finally {
      setPending(false);
    }
  }

  const fieldError = (field: ChildField) => {
    const code = errors[field];
    return code ? { errorMessage: t(`errors.${code}`) } : {};
  };

  const name = (field: "firstName" | "lastName") => (
    <TextField
      label={t(field)}
      name={field}
      value={draft[field]}
      onChange={(value) => {
        change(field, value);
      }}
      autoComplete="off"
      isRequired
      validationBehavior="aria"
      {...fieldError(field)}
    />
  );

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
      <p className="text-meta text-muted">{t("intro")}</p>
      {name("firstName")}
      {name("lastName")}
      <DateField
        label={t("dateOfBirth")}
        name="dateOfBirth"
        autoComplete="off"
        locale={locale === "en" ? "en" : "fi"}
        minValue="1900-01-01"
        maxValue={today}
        calendarLabels={{
          open: dateField("open"),
          month: dateField("month"),
          year: dateField("year"),
          previousMonth: dateField("previousMonth"),
          nextMonth: dateField("nextMonth"),
        }}
        {...fieldError("dateOfBirth")}
      />
      <RadioGroup
        label={t("gender")}
        name="gender"
        variant="pills"
        value={draft.gender}
        onChange={(value) => {
          change("gender", value);
        }}
        isRequired
        options={GENDERS.map((value) => ({ value, label: t(`genders.${value}`) }))}
        {...fieldError("gender")}
      />
      <Select
        label={t("club")}
        name="clubId"
        value={draft.clubId}
        onChange={(value) => {
          change("clubId", value);
        }}
        options={[
          { value: "", label: t("noClub") },
          ...clubs.items.map(({ id, name }) => ({ value: id, label: name })),
        ]}
        description={clubs.failed ? t("clubsFailed") : t("clubHint")}
        {...fieldError("clubId")}
      />
      <div ref={outcome} className="flex flex-col gap-2 empty:hidden">
        {failure && (
          <Notice tone="error" size="compact" isLive title={t(`failed.${failure.kind}.title`)}>
            {t(`failed.${failure.kind}.text`, { name: failure.name })}{" "}
            {(failure.kind === "alreadyGuardian" || failure.kind === "ended") && (
              <Link href={myPeoplePath(locale)}>{t("toMyPeople")}</Link>
            )}
          </Notice>
        )}
      </div>
      <ActionBar>
        <Button
          variant="secondary"
          onPress={() => {
            void navigate(returnPath, { replace: true, state: { accountId, chosen } });
          }}
        >
          {t("cancel")}
        </Button>
        <Button type="submit" isPending={pending}>
          {t("save")}
        </Button>
      </ActionBar>
    </form>
  );
}

interface Club {
  id: string;
  name: string;
}

/** The approved clubs (BR-ID-051). The club is optional, so a failure doesn't stop the form. */
function useClubs() {
  const [clubs, setClubs] = useState<{ items: Club[]; failed: boolean }>({
    items: [],
    failed: false,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    listAllClubs<Club>(
      async (cursor) => {
        const { data } = await browserApi.GET("/clubs", {
          params: { query: { limit: CLUB_PAGE_SIZE, ...(cursor && { cursor }) } },
        });
        if (!data) throw new Error("listClubs failed");
        return data;
      },
      // Past the page limit the list is cut short; the server's page logs it.
      { error: () => undefined },
    ).then(
      (items) => {
        if (active) setClubs({ items, failed: false });
      },
      () => {
        if (active) setClubs({ items: [], failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  return {
    ...clubs,
    reload: () => {
      setAttempt((before) => before + 1);
    },
  };
}
