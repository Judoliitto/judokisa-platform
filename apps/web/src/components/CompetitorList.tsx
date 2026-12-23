import type { components } from "@judokisa/api-client";
import { Table } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { inLocale, type CompetitionOverview } from "../lib/competition";

// The public competitor list (BR-REG-024): every category with its counts, and in it the
// weight classes that have competitors. Waitlisted entries are a number, never names.

type List = components["schemas"]["PublicCompetitorList"];
type Level = CompetitionOverview["level"];
type Category = List["categories"][number];
type WeightClass = Category["weightClasses"][number];
type Participant = WeightClass["competitors"][number]["participants"][number];

export function CompetitorList({ list, level }: { list: List; level: Level }) {
  const t = useTranslations("competitors");

  if (list.registeredCount === 0 && list.waitlistedCount === 0) {
    return <p className="text-muted">{t("empty")}</p>;
  }
  return (
    <>
      <Counts registered={list.registeredCount} waitlisted={list.waitlistedCount} />
      <div className="flex flex-col divide-y divide-line border-t border-line">
        {list.categories.map((category) => (
          <CategorySection
            key={category.categoryId}
            category={category}
            international={level === "KV"}
          />
        ))}
      </div>
    </>
  );
}

function Counts({ registered, waitlisted }: { registered: number; waitlisted: number }) {
  const t = useTranslations("competitors");
  return (
    <p className="text-meta text-muted">
      {[
        t("registered", { count: registered }),
        waitlisted > 0 && t("waitlisted", { count: waitlisted }),
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );
}

function CategorySection({
  category,
  international,
}: {
  category: Category;
  international: boolean;
}) {
  const t = useTranslations("competitors");
  const locale = useLocale();
  const name = inLocale(category.name, locale);
  const headingId = `category-${category.categoryId}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id={headingId} className="font-bold wrap-anywhere hyphens-auto">
          {category.code} · <span lang={name.finnishOnly ? "fi" : undefined}>{name.text}</span>
        </h3>
        <Counts registered={category.registeredCount} waitlisted={category.waitlistedCount} />
      </div>
      {category.weightClasses.length > 0 && (
        <div className="grid items-start gap-x-6 gap-y-4 md:grid-cols-2 lg:grid-cols-3">
          {category.weightClasses.map(({ weightClass, competitors }) => {
            // Kata and team categories have no weight classes.
            const weight =
              weightClass === null
                ? null
                : weightClass === "open"
                  ? t("openWeight")
                  : t("weightClass", { weight: weightClass });
            return (
              <div key={weightClass ?? ""} className="flex min-w-0 flex-col gap-1">
                {weight !== null && (
                  <h4 className="font-display text-athlete font-extrabold text-navy-600 italic">
                    {weight}
                  </h4>
                )}
                <Table
                  caption={[category.code, weight].filter(Boolean).join(" ")}
                  columns={[
                    { key: "name", header: t("name"), isRowHeader: true, isHeaderHidden: true },
                    { key: "club", header: t("club"), isHeaderHidden: true },
                  ]}
                  rows={competitors.map(({ participants }, index) => ({
                    id: String(index),
                    cells: {
                      name: <Names participants={participants} international={international} />,
                      club: <Clubs participants={participants} />,
                    },
                  }))}
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/**
 * One line per participant: a kata pair has two names. The country code shows for everyone in an
 * international competition (level KV), otherwise only when it is not FIN (BR-REG-024).
 */
function Names({
  participants,
  international,
}: {
  participants: Participant[];
  international: boolean;
}) {
  return participants.map(({ firstName, lastName, nationality }, index) => (
    <span key={index} className="block wrap-anywhere hyphens-auto">
      {firstName} {lastName}
      {(international || nationality !== "FIN") && ` (${nationality})`}
    </span>
  ));
}

/** The clubs at registration, each once. */
function Clubs({ participants }: { participants: Participant[] }) {
  const names = new Set(participants.flatMap(({ club }) => (club ? [club.name] : [])));
  return [...names].map((name) => (
    <span key={name} className="block wrap-anywhere hyphens-auto">
      {name}
    </span>
  ));
}
