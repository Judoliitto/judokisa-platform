import type { ReactNode } from "react";
import { data, useLocation } from "react-router";
import {
  Button,
  CapacityBar,
  ClassTiles,
  CompetitionCard,
  DateBlock,
  DateField,
  IconButton,
  Link,
  Menu,
  Notice,
  RegistrationPanel,
  Search,
  Select,
  Star,
  StatusBadge,
  TabNav,
  TextField,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { pathInLocale } from "../i18n/locale";
import { DevUiAdmin } from "../components/DevUiAdmin";
import { DevUiF2 } from "../components/DevUiF2";
import { DevUiF4 } from "../components/DevUiF4";
import { DevUiF8 } from "../components/DevUiF8";
import { DevUiF9 } from "../components/DevUiF9";
import { DevUiResults } from "../components/DevUiResults";
import { DevUiFamily } from "../components/DevUiFamily";
import { webConfig } from "../lib/config.server";
import { finnishToday } from "../lib/dates";
import type { Route } from "./+types/dev-ui";

// Component catalogue (design-system.md §5.1): every component in every state.
// Only locally and in preview stacks (BR-UI-010); elsewhere the route is a 404 and
// enabling it stops the server at start-up (lib/dev-features.ts).
export function loader() {
  if (!webConfig.devUiCatalogue) throw data(null, { status: 404 });
  return { today: finnishToday(webConfig.clock.now()) };
}

// Each swatch's class is written out so Tailwind generates it.
const COLOURS: readonly (readonly [token: string, swatch: string])[] = [
  ["navy-600", "bg-navy-600"],
  ["navy-800", "bg-navy-800"],
  ["sky-500", "bg-sky-500"],
  ["sky-300", "bg-sky-300"],
  ["sky-200", "bg-sky-200"],
  ["sky-50", "bg-sky-50"],
  ["on-navy", "bg-on-navy"],
  ["on-navy-muted", "bg-on-navy-muted"],
  ["ink", "bg-ink"],
  ["muted", "bg-muted"],
  ["disabled", "bg-disabled"],
  ["border", "bg-border"],
  ["line", "bg-line"],
  ["surface", "bg-surface"],
  ["bg", "bg-bg"],
  ["judogi-blue", "bg-judogi-blue"],
  ["video-offline", "bg-video-offline"],
  ["success-fg", "bg-success-fg"],
  ["success-bg", "bg-success-bg"],
  ["success-dot", "bg-success-dot"],
  ["success-tag", "bg-success-tag"],
  ["warning-fg", "bg-warning-fg"],
  ["warning-bg", "bg-warning-bg"],
  ["warning-bar", "bg-warning-bar"],
  ["warning-notice", "bg-warning-notice"],
  ["error-fg", "bg-error-fg"],
  ["error-bg", "bg-error-bg"],
  ["error-banner", "bg-error-banner"],
  ["neutral-fg", "bg-neutral-fg"],
  ["neutral-bg", "bg-neutral-bg"],
  ["medal-gold", "bg-medal-gold"],
  ["medal-silver", "bg-medal-silver"],
  ["medal-bronze", "bg-medal-bronze"],
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t-2 border-navy-600 pt-6">
      <h2 className="text-section font-bold text-navy-600 uppercase italic">{title}</h2>
      {children}
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-4">{children}</div>;
}

function OnNavy({ children }: { children: ReactNode }) {
  return (
    <div data-surface="navy" className="flex flex-wrap items-center gap-4 bg-navy-600 p-4">
      {children}
    </div>
  );
}

export default function DevUi({ loaderData }: Route.ComponentProps) {
  const t = useTranslations();
  const locale = useLocale();
  const { pathname } = useLocation();
  const other = locale === "fi" ? "en" : "fi";

  return (
    <div className="mx-auto flex max-w-page flex-col gap-10 px-4 py-10 lg:px-10">
      <title>{t("devUi.title")}</title>
      <meta name="robots" content="noindex" />
      <div className="flex flex-col gap-2">
        <h1 className="text-title font-extrabold text-navy-600 uppercase italic">
          {t("devUi.heading")}
        </h1>
        <p className="text-muted">{t("devUi.intro")}</p>
        <p>
          <Link href={pathInLocale(pathname, other)} lang={other} hrefLang={other}>
            {t("devUi.otherLanguage")}
          </Link>
        </p>
      </div>

      <Section title={t("devUi.colours")}>
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-6">
          {COLOURS.map(([token, swatch]) => (
            <li key={token} className="flex flex-col gap-1 text-meta">
              <span className={`h-12 rounded-sm border border-line ${swatch}`} />
              <code>{token}</code>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t("devUi.type")}>
        <div className="flex flex-col gap-3">
          <p className="font-display text-display font-extrabold uppercase italic">display</p>
          <p className="font-display text-title font-extrabold uppercase italic">title</p>
          <p className="font-display text-section font-bold uppercase italic">
            {t("devUi.sampleHeading")}
          </p>
          <p className="font-display text-card-title font-bold italic">Tampereen Talvijudo 2026</p>
          <p className="font-display text-tab font-bold uppercase">tab</p>
          <p className="font-display text-athlete font-semibold">{t("devUi.sampleAthlete")}</p>
          <p className="text-body">{t("devUi.sampleText")}</p>
          <p className="text-meta text-muted">{t("devUi.sampleMeta")}</p>
          <p className="text-label font-semibold tracking-wide text-muted uppercase">
            {t("devUi.sampleLabel")}
          </p>
        </div>
      </Section>

      <Section title={t("devUi.buttons")}>
        <Row>
          <Button>{t("devUi.sampleAction")}</Button>
          <Button variant="secondary">{t("devUi.sampleSecondary")}</Button>
          <Button variant="secondary" description={t("devUi.sampleDescription")}>
            {t("devUi.sampleSecondary")}
          </Button>
          <Button variant="secondary" description={t("devUi.sampleDescription")} isDisabled>
            {t("devUi.sampleSecondary")}
          </Button>
          <Button isDisabled>{t("devUi.sampleAction")}</Button>
          <Button variant="secondary" isDisabled>
            {t("devUi.sampleSecondary")}
          </Button>
        </Row>
        <OnNavy>
          <Button variant="accent">{t("devUi.sampleAccent")}</Button>
          <Button variant="accent" isDisabled>
            {t("devUi.sampleAccent")}
          </Button>
        </OnNavy>
      </Section>

      <Section title={t("devUi.iconButtons")}>
        <Row>
          <IconButton icon={Search} label={t("devUi.sampleSearch")} />
          <IconButton icon={Star} label={t("devUi.sampleFollow")} />
          <IconButton icon={Star} label={t("devUi.sampleFollow")} isDisabled />
        </Row>
        <OnNavy>
          <IconButton icon={Menu} label={t("devUi.sampleMenu")} variant="on-navy" />
        </OnNavy>
      </Section>

      <Section title={t("devUi.links")}>
        <p>
          {t("devUi.sampleText")} <Link href={pathname}>{t("devUi.sampleLink")}</Link>
        </p>
        <Row>
          <Link variant="standalone" href={pathname}>
            {t("devUi.sampleLink")}
          </Link>
          <Link variant="button" href={pathname}>
            {t("devUi.sampleSecondary")}
          </Link>
        </Row>
        <OnNavy>
          <Link variant="header" href={pathname}>
            {t("common.languageSwitchShort")}
          </Link>
          <div className="flex h-14">
            <Link variant="nav" href={pathname} aria-current="page">
              {t("nav.competitions")}
            </Link>
            <Link variant="nav" href={pathname}>
              {t("devUi.sampleHeading")}
            </Link>
          </div>
        </OnNavy>
        <div data-surface="navy" className="bg-navy-800 p-4 text-on-navy-muted">
          <Link variant="footer" href={pathname}>
            {t("devUi.sampleLink")}
          </Link>
        </div>
      </Section>

      <Section title={t("devUi.formFields")}>
        <div className="grid max-w-phone grid-cols-1 gap-4">
          <TextField
            label={t("calendar.filters.search")}
            name="sample-search"
            type="search"
            icon={Search}
          />
          <TextField label={t("devUi.sampleTextField")} name="sample-text" defaultValue="Oulu" />
          <DateField
            label={t("welcome.dateOfBirth")}
            name="sample-date"
            locale={locale}
            minValue="1900-01-01"
            maxValue={loaderData.today}
            defaultValue="14.3.2012"
            calendarLabels={{
              open: t("dateField.open"),
              month: t("dateField.month"),
              year: t("dateField.year"),
              previousMonth: t("dateField.previousMonth"),
              nextMonth: t("dateField.nextMonth"),
            }}
          />
          <DateField
            label={t("welcome.dateOfBirth")}
            name="sample-date-error"
            locale={locale}
            minValue="1900-01-01"
            maxValue={loaderData.today}
            errorMessage={t("welcome.errors.invalid")}
            calendarLabels={{
              open: t("dateField.open"),
              month: t("dateField.month"),
              year: t("dateField.year"),
              previousMonth: t("dateField.previousMonth"),
              nextMonth: t("dateField.nextMonth"),
            }}
          />
          <Select
            label={t("calendar.filters.area")}
            name="sample-area"
            options={[
              { value: "", label: t("calendar.filters.allAreas") },
              { value: "north", label: t("calendar.areas.north") },
            ]}
          />
        </div>
      </Section>

      <Section title={t("devUi.statusBadges")}>
        <Row>
          <StatusBadge tone="success">{t("devUi.sampleOpen")}</StatusBadge>
          <StatusBadge tone="warning">{t("calendar.registrationFull")}</StatusBadge>
          <StatusBadge tone="error">{t("calendar.cancelled")}</StatusBadge>
          <StatusBadge tone="neutral">{t("calendar.completed")}</StatusBadge>
        </Row>
      </Section>

      <Section title={t("devUi.statusChips")}>
        <div data-surface="navy" className="flex flex-wrap gap-3 bg-navy-600 p-4">
          <StatusBadge tone="success" variant="chip">
            {t("devUi.sampleOpen")}
          </StatusBadge>
          <StatusBadge tone="warning" variant="chip">
            {t("calendar.registrationFull")}
          </StatusBadge>
          <StatusBadge tone="error" variant="chip">
            {t("calendar.cancelled")}
          </StatusBadge>
          <StatusBadge tone="neutral" variant="chip">
            {t("calendar.completed")}
          </StatusBadge>
        </div>
      </Section>

      <Section title={t("devUi.tabs")}>
        <TabNav
          label={t("competition.tabsLabel")}
          items={[
            { href: pathname, label: t("competition.tabs.overview"), current: true },
            { href: `${pathname}#video`, label: t("competition.tabs.video") },
          ]}
        />
      </Section>

      <Section title={t("devUi.classTiles")}>
        <ClassTiles
          label={t("devUi.classTiles")}
          tiles={(
            [
              ["\u221230", "count", 5, "competitors"],
              ["\u221234", "few", 1, "few"],
              ["\u221238", "none", 0, "empty"],
              ["\u221242", "waiting", 2, "waiting"],
            ] as const
          ).map(([weight, kind, count, words]) => ({
            id: weight,
            weight,
            unit: t("manage.categories.classes.unit"),
            badge: { kind, count, words: t(`manage.categories.classes.${words}`, { count }) },
            ...(count > 0 && kind !== "waiting" && { href: pathname }),
          }))}
        />
      </Section>

      <Section title={t("devUi.notices")}>
        <Notice tone="error" title={t("competition.cancelledTitle")}>
          {t("devUi.sampleReason")}
        </Notice>
        <Notice tone="warning" title={t("competition.registration.fullHeading")}>
          {t("competition.registration.fullText")}
        </Notice>
        <Notice tone="info" title={t("competition.registration.completedHeading")} />
      </Section>

      <Section title={t("devUi.registrationPanels")}>
        <RegistrationPanel
          tone="open"
          label={t("competition.registration.label")}
          heading={t("competition.registration.openHeading")}
        >
          <CapacityBar value={231} max={250} />
          <p className="text-meta text-muted">
            {t("competition.registration.registered", { count: 231, max: 250 })}
          </p>
        </RegistrationPanel>
        <RegistrationPanel
          tone="full"
          label={t("competition.registration.label")}
          heading={t("competition.registration.fullHeading")}
        >
          <CapacityBar value={180} max={180} tone="warning" />
          <p className="text-meta text-muted">
            {t("competition.registration.registered", { count: 180, max: 180 })}
          </p>
        </RegistrationPanel>
        <RegistrationPanel
          tone="neutral"
          label={t("competition.registration.label")}
          heading={t("competition.registration.notOpenHeading")}
        />
      </Section>

      <Section title={t("devUi.dateBlocks")}>
        <Row>
          <DateBlock day="12" month={t("calendar.months.12")} />
          <DateBlock day="17–18" month={t("calendar.months.4")} />
          <DateBlock day="30–1" month={`${t("calendar.months.4")}–${t("calendar.months.5")}`} />
          <DateBlock day="19" month={t("calendar.months.12")} tone="muted" />
        </Row>
      </Section>

      <Section title={t("devUi.competitionCards")}>
        <ul className="divide-y divide-line border-b border-line">
          <li>
            <CompetitionCard
              href={pathname}
              name="Tampereen Talvijudo 2026"
              details={t("devUi.sampleMeta")}
              dateBlock={{ day: "12", month: t("calendar.months.12") }}
              status={{ tone: "success", label: t("devUi.sampleOpen") }}
            />
          </li>
          <li>
            <CompetitionCard
              href={pathname}
              name="Rovaniemen Joulujudo 2026"
              details={t("devUi.sampleCancelledMeta")}
              dateBlock={{ day: "19", month: t("calendar.months.12"), tone: "muted" }}
              status={{ tone: "error", label: t("calendar.cancelled") }}
              cancelled
            />
          </li>
        </ul>
      </Section>

      <Section title={t("devUi.filterTable")}>
        <DevUiF2 />
      </Section>

      <Section title={t("devUi.f4.title")}>
        <DevUiF4 pathname={pathname} />
      </Section>

      <Section title={t("devUi.family.title")}>
        <DevUiFamily pathname={pathname} />
      </Section>

      <Section title={t("devUi.f8.title")}>
        <DevUiF8 pathname={pathname} today={loaderData.today} />
      </Section>

      <Section title={t("devUi.record")}>
        <DevUiF9 />
      </Section>

      <Section title={t("devUi.results")}>
        <DevUiResults pathname={pathname} />
      </Section>

      <Section title={t("devUi.admin.title")}>
        <p className="text-muted">{t("devUi.admin.intro")}</p>
        <p className="flex flex-wrap gap-x-6">
          <Link variant="action" href={pathInLocale("/_dev/ui/yllapito", locale)}>
            {t("devUi.admin.frame")}
          </Link>
          <Link variant="action" href={`${pathInLocale("/_dev/ui/yllapito", locale)}?nimi=pitka`}>
            {t("devUi.admin.frameLong")}
          </Link>
        </p>
        <DevUiAdmin />
      </Section>

      <Section title={t("devUi.pageShell")}>
        <iframe
          title={t("devUi.pageShellFrame")}
          src={pathInLocale("/", locale)}
          className="h-dvh w-full max-w-phone border-2 border-line"
        />
      </Section>
    </div>
  );
}
