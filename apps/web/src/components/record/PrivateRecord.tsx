// The private record (features/competitor-record.md §5): what the public page shows, and wins,
// losses and every match. Only for the page under Omat, never for the public one (BR-REC-002).
import {
  ActingFor,
  Avatar,
  ChevronRight,
  Link,
  Lock,
  Notice,
  StatTiles,
  TabNav,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { fullName } from "../../lib/my-people";
import { competitorPath, visibilityPath } from "../../lib/navigation";
import {
  RECORD_TABS,
  recordTabPath,
  type CompetitorRecord,
  type RecordRow,
  type RecordTab,
} from "../../lib/record";
import { MatchList } from "./MatchList";
import { AchievementTiles, CompetitionHistory, RecordSection, WinsByScore } from "./parts";

export function PrivateRecord({
  record,
  isOwn,
  tab,
  addressId,
}: {
  record: CompetitorRecord;
  isOwn: boolean;
  tab: RecordTab;
  /** The person ID in the page's address; none at /omat/historia. */
  addressId: string | undefined;
}) {
  const t = useTranslations("privateRecord");
  const shared = useTranslations("competitorRecord");
  const locale = useLocale() === "en" ? "en" : "fi";
  const { person, achievements, history } = record;
  const name = fullName(person);

  return (
    <>
      {!isOwn && <ActingFor label={t("actingFor")} name={name} />}
      <div className="flex flex-col gap-1">
        <p className="text-meta text-muted">{t("title")}</p>
        {/* With large text the name goes under the avatar, as on the public page. */}
        <div className="flex flex-wrap items-center gap-4">
          <Avatar
            name={name}
            tone="solid"
            size="xl"
            avatar={person.avatar}
            avatarBelt={person.avatarBelt}
          />
          <div className="flex min-w-0 grow basis-line-part flex-col gap-1">
            <h1 className="font-display text-title font-extrabold text-navy-600 uppercase italic">
              {name}
            </h1>
            {person.clubs.length > 0 && (
              <p className="font-semibold text-muted">
                {person.clubs.map((club) => club.name).join(", ")}
              </p>
            )}
          </div>
        </div>
      </div>
      <p className="flex gap-3 rounded-sm bg-sky-50 px-4 py-3 text-meta text-navy-800">
        <Lock aria-hidden="true" className="size-5 shrink-0" />
        <span className="min-w-0">
          {isOwn ? t("whoSees") : t("whoSeesOther", { name: person.firstName })}
        </span>
      </p>
      {history.length === 0 ? (
        <>
          <RecordSection title={shared("competitions")}>
            <div className="text-muted">
              <p className="font-bold">{shared("empty")}</p>
              <p>{shared("emptyText")}</p>
            </div>
          </RecordSection>
          <PublicPage record={record} isOwn={isOwn} />
        </>
      ) : (
        <div className="flex flex-col gap-8 lg:flex-row lg:gap-10">
          <div className="flex min-w-0 flex-col gap-8 lg:w-side lg:shrink-0">
            <RecordSection title={t("summary")}>
              <AchievementTiles summary={achievements} />
              <Totals totals={record.totals} />
            </RecordSection>
            <RecordSection title={shared("winsByScore")}>
              <WinsByScore wins={achievements.winsByScore} />
            </RecordSection>
            <PublicPage record={record} isOwn={isOwn} />
          </div>
          <div className="min-w-0 flex-1">
            <TabNav
              label={t("tabsLabel")}
              isInContent
              items={RECORD_TABS.map((each) => ({
                href: recordTabPath(locale, each, addressId),
                label: t(`tabs.${each}`),
                current: each === tab,
              }))}
            />
            <h2 className="sr-only">{t(`tabs.${tab}`)}</h2>
            {tab === "matches" ? (
              <MatchList record={record} />
            ) : (
              <CompetitionHistory
                rows={history}
                column={{ header: t("winsLosses"), cell: (row) => <WinsLosses row={row} /> }}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Totals({ totals: { wins, losses, winPercentage } }: Pick<CompetitorRecord, "totals">) {
  const t = useTranslations("privateRecord");
  return (
    <StatTiles
      items={[
        { label: t("wins"), value: wins },
        { label: t("losses"), value: losses },
        {
          label: t("winPercentage"),
          value: winPercentage === null ? "–" : t("percentage", { value: winPercentage }),
        },
      ]}
    />
  );
}

/** "2–1", read as "2 voittoa, 1 tappio". */
function WinsLosses({ row: { wins, losses } }: { row: RecordRow }) {
  const t = useTranslations("privateRecord");
  return (
    <span className="font-bold whitespace-nowrap">
      <span aria-hidden="true">{`${String(wins)}–${String(losses)}`}</span>
      <span className="sr-only">{t("winsLossesText", { wins, losses })}</span>
    </span>
  );
}

/** The way to the public page, or that it is hidden. Nothing when there is none to hide. */
function PublicPage({ record, isOwn }: { record: CompetitorRecord; isOwn: boolean }) {
  const t = useTranslations("privateRecord");
  const locale = useLocale() === "en" ? "en" : "fi";
  const { person, publicPage } = record;
  if (publicPage === "none") return null;
  if (publicPage === "visible") {
    return (
      <p>
        <Link variant="action" href={competitorPath(locale, person.id)}>
          {t("publicPage")}
          <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
        </Link>
      </p>
    );
  }
  return (
    <Notice
      tone="info"
      size="compact"
      title={isOwn ? t("hiddenTitle") : t("hiddenTitleOther")}
      actions={
        <Link variant="action" href={visibilityPath(locale, isOwn ? undefined : person.id)}>
          {t("toSetting")}
        </Link>
      }
    >
      {t("hiddenText")}
    </Notice>
  );
}
