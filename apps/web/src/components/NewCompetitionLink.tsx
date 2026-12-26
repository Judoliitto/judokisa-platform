import { Link, Plus } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { myCompetitionsPath } from "../lib/manage";

export function NewCompetitionLink() {
  const t = useTranslations("manage.create");
  const locale = useLocale();
  return (
    <p className="px-1 pt-1">
      <Link variant="primary" href={`${myCompetitionsPath(locale)}/uusi`}>
        <span className="unskew-control flex items-center gap-2">
          <Plus aria-hidden="true" className="size-4 shrink-0" />
          {t("heading")}
        </span>
      </Link>
    </p>
  );
}
