// What the operator sets up in JudoShiai before, during and after the competition
// (features/results-judoshiai-files.md §3.2).
import { ChevronLeft, InstructionList, Link } from "@judokisa/ui";
import { data } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { webConfig } from "../lib/config.server";
import { manageCompetitionPath } from "../lib/manage";
import { useManagedCompetition } from "../lib/managed-competition";

export const handle = { manageTab: "results" };

export function loader() {
  if (webConfig.environment !== "local") throw data(null, { status: 404 });
  return null;
}

const GROUPS = [
  { id: "before", items: ["system", "points", "id", "weight", "names"] },
  { id: "during", items: ["withdrawal"] },
  { id: "after", items: ["privacy", "export"] },
] as const;

export default function ManageResultsChecklist() {
  const t = useTranslations("manage.resultsChecklist");
  const locale = useLocale();
  const { competition } = useManagedCompetition();

  return (
    <div className="mx-auto max-w-page px-4 py-8 hyphens-auto wrap-anywhere lg:px-10">
      <div className="flex max-w-column min-w-0 flex-col gap-4">
        <div>
          <Link variant="back" href={manageCompetitionPath(competition.id, locale, "results")}>
            <ChevronLeft aria-hidden="true" className="size-5" />
            {t("back")}
          </Link>
        </div>
        <h2 className="font-display text-section font-extrabold text-navy-600 uppercase italic">
          {t("title")}
        </h2>
        {GROUPS.map((group) => (
          <section key={group.id} className="flex flex-col gap-2">
            <h3 className="font-display text-card-title font-extrabold text-navy-600 italic">
              {t(`groups.${group.id}`)}
            </h3>
            <InstructionList
              items={group.items.map((item) => ({
                title: t(`items.${item}.title`),
                children: t(`items.${item}.text`),
              }))}
            />
          </section>
        ))}
      </div>
    </div>
  );
}
