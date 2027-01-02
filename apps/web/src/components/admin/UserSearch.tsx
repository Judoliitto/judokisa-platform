// Finding people (features/admin.md BR-ADM-001 to BR-ADM-003; design/admin-users-mockup.html),
// and what each federation role allows (BR-ADM-031).
// What is typed is personal data: the form never submits itself, and the search is kept in
// memory only, so that coming back to the page shows it again.
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import {
  Button,
  Notice,
  RoleInfo,
  RoleList,
  Search,
  Select,
  Skeleton,
  TextField,
} from "@judokisa/ui";
import { useTranslations } from "use-intl";
import {
  ACCOUNT_FILTERS,
  FEDERATION_ROLES,
  isSearchable,
  MAX_QUERY,
  NO_CRITERIA,
  searchBody,
  type AccountFilter,
  type FederationRole,
  type UserCriteria,
  type UserSearchResult,
} from "../../lib/admin-users";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";
import { NotFoundPage } from "../ErrorPage";
import { AdminPage } from "./AdminOnly";
import { AdminSection } from "./AdminSection";
import { UserList } from "./UserList";

/** The last search of the signed-in Administrator, for coming back from a person's page. */
let remembered: { accountId: string; criteria: UserCriteria } | null = null;

type Found =
  | { state: "idle" | "loading" | "failed" | "forbidden" }
  | {
      state: "done";
      items: UserSearchResult[];
      next: string | null;
      criteria: UserCriteria;
    };

export function UserSearch({ accountId }: { accountId: string }) {
  const t = useTranslations("admin.users");
  const roleName = useTranslations("admin.roles");
  // The same texts as on the person's page.
  const aboutRoles = useTranslations("admin.person.roles");
  const call = useAuthorized();
  const [form, setForm] = useState<UserCriteria>(
    () => (remembered?.accountId === accountId ? remembered.criteria : null) ?? NO_CRITERIA,
  );
  const [found, setFound] = useState<Found>({ state: "idle" });
  const [tooWide, setTooWide] = useState(false);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");
  // The first of the rows that "Show more" added, to move the focus to it.
  const [added, setAdded] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Counts the searches: an answer to an older one is dropped.
  const generation = useRef(0);

  const request = useCallback(
    (criteria: UserCriteria, cursor?: string) =>
      call((headers) =>
        browserApi.POST("/users/search", { headers, body: searchBody(criteria, cursor) }),
      ),
    [call],
  );

  const focusQuery = () => {
    formRef.current?.querySelector<HTMLInputElement>("input[name=q]")?.focus();
  };

  const search = useCallback(
    async (criteria: UserCriteria) => {
      const mine = ++generation.current;
      setFound({ state: "loading" });
      setMore("idle");
      setAdded(null);
      try {
        const { data, response } = await request(criteria);
        if (mine !== generation.current) return;
        if (response.status === 403) setFound({ state: "forbidden" });
        else if (response.status === 422) {
          setFound({ state: "idle" });
          setTooWide(true);
          focusQuery();
        } else if (!data) setFound({ state: "failed" });
        else
          setFound({ state: "done", items: data.items, next: data.nextCursor ?? null, criteria });
      } catch {
        if (mine === generation.current) setFound({ state: "failed" });
      }
    },
    [request],
  );

  // Coming back to the page: the same search again, with what is true now.
  useEffect(() => {
    if (remembered?.accountId === accountId) void search(remembered.criteria);
  }, [accountId, search]);

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSearchable(form)) {
      generation.current++;
      remembered = null;
      setFound({ state: "idle" });
      setTooWide(true);
      focusQuery();
      return;
    }
    setTooWide(false);
    remembered = { accountId, criteria: form };
    void search(form);
  }

  function clear() {
    generation.current++;
    remembered = null;
    setForm(NO_CRITERIA);
    setTooWide(false);
    setFound({ state: "idle" });
    focusQuery();
  }

  async function showMore(shown: Extract<Found, { state: "done" }>) {
    if (!shown.next || more === "loading") return;
    const mine = generation.current;
    setMore("loading");
    try {
      const { data, response } = await request(shown.criteria, shown.next);
      if (mine !== generation.current) return;
      if (response.status === 403) setFound({ state: "forbidden" });
      // The place in the list is too old to go on from: read the search again.
      else if (response.status === 400) void search(shown.criteria);
      else if (!data) setMore("failed");
      else {
        setFound({
          ...shown,
          items: [...shown.items, ...data.items],
          next: data.nextCursor ?? null,
        });
        setAdded(data.items[0]?.personId ?? null);
        setMore("idle");
      }
    } catch {
      if (mine === generation.current) setMore("failed");
    }
  }

  function change(next: Partial<UserCriteria>) {
    setForm((before) => ({ ...before, ...next }));
    setTooWide(false);
  }

  if (found.state === "forbidden") return <NotFoundPage />;

  const count =
    found.state === "done"
      ? found.next
        ? t("firstCount", { count: found.items.length })
        : t("count", { count: found.items.length })
      : "";
  // Read out when an answer arrives.
  const summary =
    found.state === "loading"
      ? t("searching")
      : found.state === "done"
        ? found.items.length
          ? count
          : t("noneTitle")
        : "";

  return (
    <AdminPage>
      <title>{t("title")}</title>
      <meta name="robots" content="noindex" />
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
          {t("title")}
        </h1>
        <p className="text-muted">{t("lead")}</p>
      </div>
      {/* method: should the browser ever send the form itself, not in the address. */}
      <form
        ref={formRef}
        method="post"
        role="search"
        aria-label={t("searchLabel")}
        noValidate
        onSubmit={submit}
        className="grid items-start gap-4 rounded-sm bg-surface p-4 lg:grid-cols-5 lg:p-5"
      >
        <div className="min-w-0 lg:col-span-2">
          <TextField
            label={t("query")}
            name="q"
            type="search"
            autoComplete="off"
            maxLength={MAX_QUERY}
            value={form.q}
            onChange={(q) => {
              change({ q });
            }}
            description={t("queryHint")}
            {...(tooWide && { errorMessage: t("tooWide") })}
          />
        </div>
        <Select
          label={t("account")}
          name="account"
          value={form.account}
          onChange={(account) => {
            change({ account: account as AccountFilter });
          }}
          options={ACCOUNT_FILTERS.map((value) => ({
            value,
            label: t(`accountFilter.${value === "" ? "all" : value}`),
          }))}
        />
        <Select
          label={t("role")}
          name="role"
          value={form.role}
          onChange={(role) => {
            change({ role: role as FederationRole | "" });
          }}
          options={[
            { value: "", label: t("allRoles") },
            ...FEDERATION_ROLES.map((value) => ({ value, label: roleName(value) })),
          ]}
        />
        {/* Level with the boxes beside it, under their labels. */}
        <div className="flex flex-col lg:pt-6">
          <Button type="submit">
            <Search aria-hidden="true" className="size-5" />
            {t("submit")}
          </Button>
        </div>
      </form>
      <p role="status" className="sr-only">
        {summary}
      </p>
      {found.state === "idle" && (
        <div className="rounded-sm bg-surface px-4 py-6">
          <p className="font-bold">{t("introTitle")}</p>
          <p className="text-meta text-muted">{t("introText")}</p>
        </div>
      )}
      {found.state === "loading" && <Skeleton label={t("searching")} />}
      {found.state === "failed" && (
        <Notice
          tone="error"
          size="compact"
          title={t("failed")}
          isLive
          actions={
            <Button variant="secondary" onPress={() => void search(remembered?.criteria ?? form)}>
              {t("retry")}
            </Button>
          }
        />
      )}
      {found.state === "done" && found.items.length === 0 && (
        <div className="flex flex-col items-start gap-1 rounded-sm bg-surface px-4 py-6">
          <p className="font-bold">{t("noneTitle")}</p>
          <p className="text-meta text-muted">{t("noneText")}</p>
          <Button variant="text" onPress={clear}>
            {t("clear")}
          </Button>
        </div>
      )}
      {found.state === "done" && found.items.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <p className="font-bold">{count}</p>
            <Button variant="text" onPress={clear}>
              {t("clear")}
            </Button>
          </div>
          <UserList people={found.items} focused={added} />
          {more === "failed" && <Notice tone="error" size="compact" title={t("failed")} isLive />}
          {found.next && (
            <div className="flex pt-2">
              <Button
                variant="secondary"
                isPending={more === "loading"}
                onPress={() => void showMore(found)}
              >
                {t("more")}
              </Button>
            </div>
          )}
        </div>
      )}
      <AdminSection title={aboutRoles("title")}>
        <p className="text-meta text-muted">{aboutRoles("lead")}</p>
        <RoleList>
          {FEDERATION_ROLES.map((role) => (
            <RoleInfo key={role} name={roleName(role)} description={aboutRoles(`about.${role}`)} />
          ))}
        </RoleList>
      </AdminSection>
    </AdminPage>
  );
}
