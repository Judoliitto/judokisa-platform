// The settings tab (F8-setup-draft, F8-setup-read-only): the setup sections, each saved on its
// own, the checklist of what publishing still needs, and rows leading to the other tabs.
import { useEffect } from "react";
import { ChevronRight, Link, SectionNav, SetupChecklist, Skeleton } from "@judokisa/ui";
import { data, useLocation } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import {
  Basics,
  Capacity,
  Dates,
  KeyFacts,
  Logistics,
  RefereeNeed,
} from "../components/settings/Sections";
import { SectionFrame } from "../components/settings/Section";
import { StatusPanel } from "../components/status/StatusPanel";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import { useEditRights } from "../lib/edit-rights";
import { manageCompetitionPath, type ManageTab } from "../lib/manage";
import { useManagedCompetition } from "../lib/managed-competition";
import { CHECK_SECTIONS, type CheckCode } from "../lib/settings-form";
import type { Route } from "./+types/manage-settings";

export const handle = { manageTab: "settings" };

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return { today: finnishToday(webConfig.clock.now()) };
}

/** The done rows of the checklist: each stands for the requirements it names. */
const DONE_GROUPS: readonly (readonly [key: string, codes: readonly CheckCode[]])[] = [
  ["basics", ["area"]],
  ["place", ["venue_name", "city"]],
  ["registration", ["registration_opens_at", "registration_closes_at"]],
  ["tatami", ["tatami_count"]],
  ["categories", ["categories"]],
];

export default function ManageSettings({ loaderData }: Route.ComponentProps) {
  const t = useTranslations("manage.settings");
  const tabs = useTranslations("manage.shell.tabs");
  const locale = useLocale();
  const { competition } = useManagedCompetition();
  const rights = useEditRights(competition.id);
  const { hash } = useLocation();
  const ready = rights !== null;

  // A checklist or section link moves focus with the page, not only the scroll position.
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.focus();
  }, [hash, ready]);

  if (!rights) {
    return (
      <div className="mx-auto max-w-page px-4 py-8 lg:px-10">
        <Skeleton label={t("loading")} />
      </div>
    );
  }

  const missing = competition.setupChecklist;
  const href = (code: CheckCode) => {
    const section = CHECK_SECTIONS[code];
    return section === "sarjat"
      ? manageCompetitionPath(competition.id, locale, "categories")
      : `#${section}`;
  };
  const checklist = [
    ...missing.map((code) => ({
      id: code,
      label: t(`checklist.${code}`),
      done: false,
      href: href(code),
    })),
    ...DONE_GROUPS.filter(([, codes]) => !codes.some((code) => missing.includes(code))).map(
      ([key]) => ({
        id: key,
        label: t(`checklist.done.${key as "basics"}`),
        done: true,
      }),
    ),
  ];
  const lacking = new Set<string>(missing.map((code) => CHECK_SECTIONS[code]));
  const sections = [
    ["perustiedot", t("basics")],
    ["paivat", t("dates")],
    ["kapasiteetti", t("capacity")],
    ["tiedot", t("keyFacts")],
    ["logistiikka", t("logistics")],
    ["tuomarit", t("referees")],
    ["sarjat", tabs("categories")],
    ["lisakentat", tabs("extraFields")],
    ["video", tabs("video")],
  ] as const;
  const draft = competition.status === "draft";
  const props = {
    competition,
    rights,
    lastDate: `${String(Number(loaderData.today.slice(0, 4)) + 5)}-12-31`,
  };
  const categories = competition.categories;
  const summaries: [id: string, tab: ManageTab, text: string, edit: boolean][] = [
    [
      "sarjat",
      "categories",
      t("categorySummary", {
        categories: categories.length,
        weights: categories.reduce((sum, item) => sum + item.weightClasses.length, 0),
        entries: categories.reduce((sum, item) => sum + item.registeredCount, 0),
      }),
      rights.settings,
    ],
    [
      "lisakentat",
      "extraFields",
      t("extraFieldSummary", { count: competition.extraFields.length }),
      rights.settings,
    ],
    [
      "video",
      "video",
      t("videoSummary", {
        layout: competition.video.layout,
        count: competition.video.streams.length,
      }),
      rights.video,
    ],
  ];

  return (
    <div className="mx-auto grid max-w-page grid-cols-1 items-start gap-8 px-4 py-8 hyphens-auto wrap-anywhere lg:grid-cols-3 lg:px-10">
      <div className="flex min-w-0 flex-col gap-4 lg:order-last">
        {draft && (
          <SetupChecklist
            label={t("checklist.label")}
            heading={
              missing.length
                ? t("checklist.missing", { count: missing.length })
                : t("checklist.complete")
            }
            items={checklist}
            missingText={t("checklist.missingWord")}
            doneText={t("checklist.doneWord")}
          />
        )}
        {/* One place for every status, so that it keeps its state when the status changes. */}
        <StatusPanel
          competition={competition}
          today={loaderData.today}
          mayChange={rights.settings}
        />
        <div className="hidden lg:block">
          <SectionNav
            label={t("sections")}
            items={sections.map(([id, label]) => ({
              href: `#${id}`,
              label,
              ...(draft && lacking.has(id) ? { marker: t("checklist.marker") } : {}),
            }))}
          />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-8 lg:col-span-2">
        <Basics {...props} />
        <Dates {...props} />
        <Capacity {...props} />
        <KeyFacts {...props} />
        <Logistics {...props} />
        <RefereeNeed {...props} />
        {summaries.map(([id, tab, text, edit]) => (
          <SectionFrame key={id} id={id} title={tabs(tab)}>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-surface px-5 py-4">
              <p>{text}</p>
              <Link variant="standalone" href={manageCompetitionPath(competition.id, locale, tab)}>
                <span className="inline-flex items-center gap-1">
                  {t(edit ? "editTab" : "viewTab", { tab })}
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
                </span>
              </Link>
            </div>
          </SectionFrame>
        ))}
      </div>
    </div>
  );
}
