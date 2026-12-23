// The six editable sections of the settings tab (features/competitions.md §5 "Setup"), each
// with the fields of one permission action (§3 "Which action edits which field").
import { useEffect, useRef, useState } from "react";
import {
  BilingualField,
  Button,
  DateField,
  DateTimeField,
  IconButton,
  RadioGroup,
  ReadOnlyField,
  Select,
  TextField,
  Trash,
  finnishFromInstant,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { formatDateRange, formatFinnishDay, formatFinnishTime } from "../../lib/dates";
import type { EditRights } from "../../lib/edit-rights";
import { AREAS, LEVELS } from "../../lib/filters";
import type { ManagedCompetition } from "../../lib/manage";
import type { CheckCode, FieldErrors } from "../../lib/settings-form";
import { EditSection, SectionFrame } from "./Section";

interface Props {
  competition: ManagedCompetition;
  rights: EditRights;
  /** The last date the calendars offer, "yyyy-mm-dd". */
  lastDate: string;
}

const FIRST_DATE = "2020-01-01";

function useFields(competition: ManagedCompetition) {
  const t = useTranslations("manage.settings");
  const dateField = useTranslations("dateField");
  const locale = useLocale();
  const calendarLabels = {
    open: dateField("open"),
    month: dateField("month"),
    year: dateField("year"),
    previousMonth: dateField("previousMonth"),
    nextMonth: dateField("nextMonth"),
  };
  return {
    t,
    locale,
    calendarLabels,
    /** The error text of a field, as the property the components take. */
    error: (errors: FieldErrors, field: string) => {
      const code = errors[field];
      return code ? { errorMessage: t(`errors.${code}`) } : {};
    },
    /** "Tarvitaan julkaisuun" on a field a draft still needs (BR-CMP-020). */
    needed: (code: CheckCode) => {
      return competition.status === "draft" && competition.setupChecklist.includes(code)
        ? { flag: t("neededToPublish") }
        : {};
    },
    /** A moment as people read it, or nothing. */
    moment: (instant: string | null) => {
      return instant
        ? t("dateAndTime", {
            date: formatFinnishDay(instant),
            time: formatFinnishTime(instant, locale),
          })
        : "";
    },
  };
}

export function Basics({ competition, rights }: Props) {
  const { t, locale, error, needed } = useFields(competition);
  const level = useTranslations("calendar.levels");
  const area = useTranslations("calendar.areas");
  const editions = useEditions(competition);
  const previous = editions.find((item) => item.id === competition.previousEditionId);
  const address = `judokisa.fi/kilpailut/${competition.slug}`;
  const draft = competition.status === "draft";

  if (!rights.settings) {
    return (
      <SectionFrame id="perustiedot" title={t("basics")} note={t("managerOnly")}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <ReadOnlyField label={t("name")} value={competition.name} emptyText={t("notSet")} />
          <ReadOnlyField label={t("slug")} value={address} emptyText={t("notSet")} />
          <ReadOnlyField
            label={t("level")}
            value={level(competition.level as "Muu")}
            emptyText={t("notSet")}
          />
          <ReadOnlyField
            label={t("area")}
            value={competition.area ? area(competition.area as "south") : ""}
            emptyText={t("notSet")}
          />
          <ReadOnlyField label={t("previous")} value={previous?.name} emptyText={t("notSet")} />
        </div>
      </SectionFrame>
    );
  }

  return (
    <EditSection
      id="perustiedot"
      title={t("basics")}
      kind="settings"
      values={[
        competition.name,
        competition.slug,
        competition.level,
        competition.area,
        competition.previousEditionId,
      ]}
      read={(form) => ({
        name: form.required("name"),
        ...(draft ? {} : { slug: form.required("slug") }),
        level: form.raw("level"),
        area: form.optional("area"),
        previousEditionId: form.optional("previousEditionId"),
      })}
    >
      {(errors) => (
        <>
          <TextField
            label={t("name")}
            name="name"
            defaultValue={competition.name}
            maxLength={200}
            isRequired
            validationBehavior="aria"
            {...error(errors, "name")}
          />
          {draft ? (
            <div className="flex flex-col gap-1">
              <ReadOnlyField label={t("slug")} value={address} emptyText={t("notSet")} />
              <p className="text-meta text-muted">{t("slugFollowsName")}</p>
            </div>
          ) : (
            <TextField
              label={t("slug")}
              name="slug"
              textBefore="judokisa.fi/kilpailut/"
              defaultValue={competition.slug}
              maxLength={200}
              description={t("slugRedirects")}
              {...error(errors, "slug")}
            />
          )}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <Select
              label={t("level")}
              name="level"
              defaultValue={competition.level}
              options={LEVELS.filter(
                // To or from KV also needs competition.create_kv (BR-CMP-007).
                (value) => rights.kv || (value === "KV") === (competition.level === "KV"),
              ).map((value) => ({ value, label: level(value as "Muu") }))}
              {...error(errors, "level")}
            />
            <Select
              label={t("area")}
              name="area"
              defaultValue={competition.area ?? ""}
              options={[
                { value: "", label: t("chooseArea") },
                ...AREAS.map((value) => ({ value, label: area(value as "south") })),
              ]}
              {...needed("area")}
              {...error(errors, "area")}
            />
          </div>
          <Select
            key={editions.length}
            label={t("previous")}
            name="previousEditionId"
            defaultValue={competition.previousEditionId ?? ""}
            options={[
              { value: "", label: t("noPrevious") },
              ...(competition.previousEditionId && !previous
                ? [{ value: competition.previousEditionId, label: t("currentChoice") }]
                : []),
              ...editions.map((item) => ({
                value: item.id,
                label: `${item.name} · ${formatDateRange(item.startsOn, item.endsOn, locale)}`,
              })),
            ]}
            description={t("previousHint")}
            {...error(errors, "previousEditionId")}
          />
        </>
      )}
    </EditSection>
  );
}

type Edition = { id: string; name: string; startsOn: string; endsOn: string };

/** Public competitions that start before this one, newest first (BR-CMP-013). */
function useEditions(competition: ManagedCompetition): Edition[] {
  const [items, setItems] = useState<Edition[]>([]);
  useEffect(() => {
    let active = true;
    const list = (when: "past" | "upcoming") =>
      browserApi
        .GET("/competitions", { params: { query: { when, limit: 200 } } })
        .then(({ data }) => data?.items ?? []);
    Promise.all([list("past"), list("upcoming")])
      .then((lists) => {
        if (active) setItems(lists.flat());
      })
      .catch(() => {
        // Without the list the current choice stays.
      });
    return () => {
      active = false;
    };
  }, []);
  return items
    .filter((item) => item.id !== competition.id && item.startsOn < competition.startsOn)
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn));
}

const MOMENTS = [
  ["registrationOpensAt", "registration_opens_at", "opens"],
  ["registrationClosesAt", "registration_closes_at", "closes"],
  ["changesAllowedUntil", "changes_allowed_until", "changes"],
] as const;

export function Dates({ competition, rights, lastDate }: Props) {
  const { t, locale, calendarLabels, error, needed, moment } = useFields(competition);
  const days = [
    ["startsOn", competition.startsOn],
    ["endsOn", competition.endsOn],
  ] as const;

  if (!rights.settings) {
    return (
      <SectionFrame id="paivat" title={t("dates")} note={t("managerOnly")}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {days.map(([field, value]) => (
            <ReadOnlyField
              key={field}
              label={t(field)}
              value={formatDateRange(value, value, locale)}
              emptyText={t("notSet")}
            />
          ))}
          {MOMENTS.map(([field, , label]) => (
            <ReadOnlyField
              key={field}
              label={t(label)}
              value={moment(competition[field])}
              emptyText={t("notSet")}
            />
          ))}
        </div>
      </SectionFrame>
    );
  }

  return (
    <EditSection
      id="paivat"
      title={t("dates")}
      kind="settings"
      values={[...days, ...MOMENTS.map(([field]) => competition[field])]}
      read={(form) => ({
        startsOn: form.date("startsOn"),
        endsOn: form.date("endsOn"),
        ...Object.fromEntries(MOMENTS.map(([field]) => [field, form.instant(field)])),
      })}
    >
      {(errors) => (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {days.map(([field, value]) => {
            const [year, month, day] = value.split("-").map(Number);
            return (
              <DateField
                key={field}
                label={t(`${field}Format`)}
                name={field}
                defaultValue={`${String(day)}.${String(month)}.${String(year)}`}
                locale={locale}
                minValue={FIRST_DATE}
                maxValue={lastDate}
                calendarLabels={calendarLabels}
                isRequired
                {...error(errors, field)}
              />
            );
          })}
          {MOMENTS.map(([field, code, label]) => {
            const current = competition[field];
            const typed = current ? finnishFromInstant(current) : null;
            return (
              <DateTimeField
                key={field}
                label={t(label)}
                dateLabel={t("dateInput")}
                timeLabel={t("timeInput")}
                dateName={`${field}-date`}
                timeName={`${field}-time`}
                timeText={t("timeText")}
                datePlaceholder={t("datePlaceholder")}
                timePlaceholder={t("timePlaceholder")}
                defaultDate={typed?.date ?? ""}
                defaultTime={typed?.time ?? ""}
                locale={locale}
                minValue={FIRST_DATE}
                maxValue={lastDate}
                calendarLabels={calendarLabels}
                {...needed(code)}
                {...error(errors, field)}
              />
            );
          })}
        </div>
      )}
    </EditSection>
  );
}

export function Capacity({ competition, rights }: Props) {
  const { t, error } = useFields(competition);
  if (!rights.settings) {
    return (
      <SectionFrame id="kapasiteetti" title={t("capacity")} note={t("managerOnly")}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <ReadOnlyField
            label={t("maxEntries")}
            value={competition.maxEntries}
            emptyText={t("noLimit")}
          />
          <ReadOnlyField
            label={t("promotion")}
            value={t(competition.waitlistPromotion)}
            emptyText={t("notSet")}
          />
        </div>
      </SectionFrame>
    );
  }
  return (
    <EditSection
      id="kapasiteetti"
      title={t("capacity")}
      kind="settings"
      values={[competition.maxEntries, competition.waitlistPromotion]}
      read={(form) => ({
        maxEntries: form.number("maxEntries"),
        waitlistPromotion: form.raw("waitlistPromotion"),
      })}
    >
      {(errors) => (
        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
          <TextField
            label={t("maxEntries")}
            name="maxEntries"
            inputMode="numeric"
            defaultValue={String(competition.maxEntries ?? "")}
            textAfter={t("competitors")}
            description={t("maxEntriesHint")}
            {...error(errors, "maxEntries")}
          />
          <RadioGroup
            label={t("promotion")}
            name="waitlistPromotion"
            defaultValue={competition.waitlistPromotion}
            options={[
              { value: "automatic", label: t("automatic"), description: t("automaticHint") },
              { value: "manual", label: t("manual") },
            ]}
            {...error(errors, "waitlistPromotion")}
          />
        </div>
      )}
    </EditSection>
  );
}

const TEXTS = ["weighIn", "entryFee", "paymentInstructions"] as const;

export function KeyFacts({ competition, rights }: Props) {
  const { t, locale, error } = useFields(competition);
  if (!rights.settings) {
    return (
      <SectionFrame id="tiedot" title={t("keyFacts")} note={t("managerOnly")}>
        <div className="flex flex-col gap-4">
          {TEXTS.map((field) => (
            <ReadOnlyField
              key={field}
              label={t(field)}
              value={(locale === "en" && competition[field]?.en) || competition[field]?.fi}
              emptyText={t("notSet")}
            />
          ))}
        </div>
      </SectionFrame>
    );
  }
  return (
    <EditSection
      id="tiedot"
      title={t("keyFacts")}
      kind="settings"
      values={TEXTS.map((field) => competition[field])}
      read={(form) => Object.fromEntries(TEXTS.map((field) => [field, form.bilingual(field)]))}
    >
      {(errors) => (
        <>
          {TEXTS.map((field) => (
            <BilingualField
              key={field}
              label={t(field)}
              multiline
              finnish={{
                name: `${field}-fi`,
                label: t("inFinnish"),
                defaultValue: competition[field]?.fi ?? "",
                ...error(errors, field),
              }}
              english={{
                name: `${field}-en`,
                label: t("inEnglish"),
                defaultValue: competition[field]?.en ?? "",
              }}
              optionalText={t("optional")}
              missingHint={t("shownInFinnish")}
            />
          ))}
          <p className="text-meta text-muted">{t("noPersonalData")}</p>
        </>
      )}
    </EditSection>
  );
}

const PLACE = [
  ["venueName", "venue_name", 200],
  ["streetAddress", "street_address", 200],
  ["city", "city", 100],
] as const;

export function Logistics({ competition, rights }: Props) {
  const { t, error, needed } = useFields(competition);
  if (!rights.logistics) {
    return (
      <SectionFrame id="logistiikka" title={t("logistics")} note={t("managerOnly")}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {PLACE.map(([field]) => (
            <ReadOnlyField
              key={field}
              label={t(field)}
              value={competition[field]}
              emptyText={t("notSet")}
            />
          ))}
          <ReadOnlyField
            label={t("tatamiCount")}
            value={competition.tatamiCount}
            emptyText={t("notSet")}
          />
          <ReadOnlyField
            label={t("matchDuration")}
            value={competition.matchDurationMinutes}
            emptyText={t("notSet")}
          />
        </div>
      </SectionFrame>
    );
  }
  return (
    <EditSection
      id="logistiikka"
      title={t("logistics")}
      kind="logistics"
      values={[
        ...PLACE.map(([field]) => competition[field]),
        competition.tatamiCount,
        competition.matchDurationMinutes,
      ]}
      read={(form) => ({
        ...Object.fromEntries(PLACE.map(([field]) => [field, form.optional(field)])),
        tatamiCount: form.number("tatamiCount", 1, 20),
        matchDurationMinutes: form.number("matchDurationMinutes", 1, 10),
      })}
    >
      {(errors) => (
        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
          {PLACE.map(([field, code, length]) => (
            <div key={field} className={field === "venueName" ? "md:col-span-2" : undefined}>
              <TextField
                label={t(field)}
                name={field}
                defaultValue={competition[field] ?? ""}
                maxLength={length}
                {...needed(code)}
                {...error(errors, field)}
              />
            </div>
          ))}
          <TextField
            label={t("tatamiCount")}
            name="tatamiCount"
            inputMode="numeric"
            defaultValue={String(competition.tatamiCount ?? "")}
            {...needed("tatami_count")}
            {...error(errors, "tatamiCount")}
          />
          <TextField
            label={t("matchDuration")}
            name="matchDurationMinutes"
            inputMode="numeric"
            defaultValue={String(competition.matchDurationMinutes ?? "")}
            textAfter={t("minutes")}
            {...error(errors, "matchDurationMinutes")}
          />
        </div>
      )}
    </EditSection>
  );
}

export function RefereeNeed({ competition, rights }: Props) {
  const { t } = useFields(competition);
  if (!rights.logistics) {
    return (
      <SectionFrame id="tuomarit" title={t("referees")} note={t("managerOnly")}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <ReadOnlyField
            label={t("refereeTarget")}
            value={competition.refereeTarget}
            emptyText={t("notSet")}
          />
          <ReadOnlyField
            label={t("levels")}
            value={competition.refereeNeed
              .map((need) => t("levelCount", { level: need.minLicenseLevel, count: need.minCount }))
              .join(", ")}
            emptyText={t("notSet")}
          />
        </div>
      </SectionFrame>
    );
  }
  return (
    <EditSection
      id="tuomarit"
      title={t("referees")}
      kind="logistics"
      values={[competition.refereeTarget, competition.refereeNeed]}
      read={(form) => {
        const rows = form.all("needLevel").map((level, index) => ({
          minLicenseLevel: level,
          minCount: Number(form.all("needCount")[index]),
        }));
        rows.forEach((row, index) => {
          if (!row.minLicenseLevel) {
            form.errors[`refereeNeed.${String(index)}.minLicenseLevel`] = "required";
          }
          if (!Number.isInteger(row.minCount) || row.minCount < 1) {
            form.errors[`refereeNeed.${String(index)}.minCount`] = "number";
          }
        });
        return { refereeTarget: form.number("refereeTarget", 0), refereeNeed: rows };
      }}
    >
      {(errors) => <NeedFields competition={competition} errors={errors} />}
    </EditSection>
  );
}

function NeedFields({
  competition,
  errors,
}: {
  competition: ManagedCompetition;
  errors: FieldErrors;
}) {
  const { t, error } = useFields(competition);
  const [rows, setRows] = useState(() =>
    competition.refereeNeed.map((need, key) => ({ key, ...need })),
  );
  const next = useRef(competition.refereeNeed.length);
  const fields = useRef<HTMLDivElement>(null);
  const moved = useRef<"added" | "removed" | null>(null);

  useEffect(() => {
    // Focus follows a new row; after a removal it goes to the add button, the last one here.
    const selector = moved.current === "added" ? "input[name=needLevel]" : "button";
    if (moved.current) {
      const targets = fields.current?.querySelectorAll<HTMLElement>(selector);
      targets?.[targets.length - 1]?.focus();
      moved.current = null;
    }
  }, [rows.length]);

  return (
    <div ref={fields} className="flex flex-col gap-5">
      <div className="md:w-1/2">
        <TextField
          label={t("refereeTarget")}
          name="refereeTarget"
          inputMode="numeric"
          defaultValue={String(competition.refereeTarget ?? "")}
          {...error(errors, "refereeTarget")}
        />
      </div>
      <fieldset className="flex flex-col items-start gap-3">
        <legend className="mb-2 text-meta font-semibold text-muted">{t("levels")}</legend>
        {rows.map((row, index) => (
          <div key={row.key} className="flex flex-wrap items-start gap-3">
            <TextField
              label={t("minLevel")}
              name="needLevel"
              defaultValue={row.minLicenseLevel}
              maxLength={200}
              {...error(errors, `refereeNeed.${String(index)}.minLicenseLevel`)}
            />
            <TextField
              label={t("minCount")}
              name="needCount"
              inputMode="numeric"
              defaultValue={String(row.minCount || "")}
              {...error(errors, `refereeNeed.${String(index)}.minCount`)}
            />
            <IconButton
              icon={Trash}
              label={t("removeLevel", { number: index + 1 })}
              onPress={() => {
                moved.current = "removed";
                setRows(rows.filter((other) => other.key !== row.key));
              }}
            />
          </div>
        ))}
        <Button
          variant="secondary"
          onPress={() => {
            moved.current = "added";
            setRows([...rows, { key: next.current++, minLicenseLevel: "", minCount: 0 }]);
          }}
        >
          {t("addLevel")}
        </Button>
      </fieldset>
    </div>
  );
}
