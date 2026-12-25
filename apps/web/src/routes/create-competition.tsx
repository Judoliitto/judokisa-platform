// Create a competition (F8-create, F8-create-commission; BR-CMP-006, BR-CMP-008): name, level
// and dates make a draft. Copying an earlier competition is not built (AC-CMP-007).
import { useContext, useEffect, useRef, useState } from "react";
import {
  Button,
  DateField,
  Link,
  RadioGroup,
  ReadOnlyField,
  Skeleton,
  TextField,
  isoFromFinnishDate,
} from "@judokisa/ui";
import { data, useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../i18n/locale";
import { browserApi } from "../lib/api";
import { useAuthorized } from "../lib/authorized";
import { LEVELS } from "../lib/filters";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import {
  createErrors,
  createIssues,
  manageCompetitionPath,
  mayCreate,
  myCompetitionsPath,
  saveResult,
  slugPreview,
  type CreateErrors,
} from "../lib/manage";
import { SessionContext } from "../lib/session";
import type { PageHandle } from "../lib/navigation";
import type { Route } from "./+types/create-competition";

export const handle: PageHandle = {
  section: "personal",
  back: ({ locale }) => ({ href: myCompetitionsPath(locale), name: "manage.shell.heading" }),
};

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return { today: finnishToday(webConfig.clock.now()) };
}

export default function CreateCompetition({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("manage.create");
  const locale = useLocale();
  const context = useContext(SessionContext);
  const account = context?.session?.account;
  const allowed = mayCreate(account?.roles ?? []);

  return (
    <div className="mx-auto flex max-w-page flex-col gap-6 px-4 py-10 hyphens-auto wrap-anywhere lg:px-10">
      <title>{t("heading")}</title>
      <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
        {t("heading")}
      </h1>
      {context?.restoring ? (
        <Skeleton label={t("loading")} />
      ) : !account ? (
        <p>
          {t("signInFirst")} <Link href={pathInLocale("/kirjaudu", locale)}>{t("toSignIn")}</Link>
        </p>
      ) : !allowed.kv ? (
        <div className="flex flex-col items-start gap-3">
          <p>{t("notAllowed")}</p>
          <Link href={myCompetitionsPath(locale)}>{t("toMyCompetitions")}</Link>
        </div>
      ) : (
        <CreateForm key={account.accountId} allowed={allowed} today={loaderData.today} />
      )}
    </div>
  );
}

function CreateForm({ allowed, today }: { allowed: { other: boolean }; today: string }) {
  const t = useTranslations("manage.create");
  const level = useTranslations("calendar.levels");
  const dateField = useTranslations("dateField");
  const locale = useLocale();
  const navigate = useNavigate();
  const call = useAuthorized();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState(allowed.other ? "" : "KV");
  const [errors, setErrors] = useState<CreateErrors>({});
  const [failed, setFailed] = useState<"denied" | "failed" | null>(null);
  const [pending, setPending] = useState(false);
  // The same request sent again keeps its key, so it can't make a second competition.
  const sent = useRef({ body: "", key: "" });

  useEffect(() => {
    const invalid = form.current?.querySelector<HTMLElement>("[aria-invalid=true]");
    const target = invalid?.matches("input") ? invalid : invalid?.querySelector("input");
    target?.focus();
  }, [errors]);

  const calendarLabels = {
    open: dateField("open"),
    month: dateField("month"),
    year: dateField("year"),
    previousMonth: dateField("previousMonth"),
    nextMonth: dateField("nextMonth"),
  };
  const lastDate = `${String(Number(today.slice(0, 4)) + 5)}-12-31`;
  const address = slugPreview(name);

  async function submit(values: FormData) {
    if (pending) return;
    const text = (field: string) => {
      const value = values.get(field);
      return typeof value === "string" ? value : "";
    };
    const typed = { name, level: chosen, starts: text("startsOn"), ends: text("endsOn") };
    const own = createErrors(typed, isoFromFinnishDate);
    setErrors(own);
    setFailed(null);
    if (Object.keys(own).length) return;

    const body = {
      name: name.trim(),
      level: chosen as (typeof LEVELS)[number],
      startsOn: isoFromFinnishDate(typed.starts.trim()) ?? "",
      endsOn: isoFromFinnishDate(typed.ends.trim()) ?? "",
    };
    const json = JSON.stringify(body);
    if (sent.current.body !== json) sent.current = { body: json, key: crypto.randomUUID() };

    setPending(true);
    try {
      const path = chosen === "KV" ? "/competitions/kv" : "/competitions";
      const {
        data: created,
        error,
        response,
      } = await call((headers) =>
        browserApi.POST(path, {
          headers,
          params: { header: { "Idempotency-Key": sent.current.key } },
          body,
        }),
      );
      if (created) {
        await navigate(manageCompetitionPath(created.id, locale));
        return;
      }
      const result = saveResult(response, error);
      if (result.outcome === "invalid") {
        const issues = createIssues(result.issues);
        setErrors(issues);
        if (Object.keys(issues).length === 0) setFailed("failed");
        return;
      }
      setFailed(result.outcome === "denied" ? "denied" : "failed");
    } catch {
      setFailed("failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 lg:w-3/5">
      <p className="text-muted">{t("intro")}</p>
      <form
        ref={form}
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(new FormData(event.currentTarget));
        }}
      >
        <TextField
          label={t("name")}
          name="name"
          value={name}
          onChange={setName}
          isRequired
          maxLength={200}
          description={
            address
              ? t("address", { address: `judokisa.fi/kilpailut/${address}` })
              : t("addressHint")
          }
          errorMessage={errors.name && t(`errors.${errors.name}`)}
        />
        {allowed.other ? (
          <RadioGroup
            label={t("level")}
            variant="pills"
            name="level"
            value={chosen}
            onChange={setChosen}
            isRequired
            options={LEVELS.map((value) => ({ value, label: level(value as "Muu") }))}
            description={t("levelHint")}
            errorMessage={errors.level && t(`errors.${errors.level}`)}
          />
        ) : (
          <div className="flex flex-col gap-2">
            <ReadOnlyField label={t("level")} value={t("kvLevel")} emptyText="" />
            <p className="text-meta text-muted">{t("kvOnly")}</p>
          </div>
        )}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {(["startsOn", "endsOn"] as const).map((field) => {
            const error = errors[field];
            return (
              <DateField
                key={field}
                label={t(field)}
                name={field}
                locale={locale}
                minValue="2020-01-01"
                maxValue={lastDate}
                calendarLabels={calendarLabels}
                isRequired
                {...(error ? { errorMessage: t(`errors.${error}`) } : {})}
              />
            );
          })}
        </div>
        {failed && <p role="alert">{t(failed)}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" isDisabled={pending}>
            {t("submit")}
          </Button>
          <Link variant="button" href={myCompetitionsPath(locale)}>
            {t("cancel")}
          </Link>
        </div>
      </form>
    </div>
  );
}
