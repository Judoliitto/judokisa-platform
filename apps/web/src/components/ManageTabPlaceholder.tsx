import { useTranslations } from "use-intl";
import type { ManageTab } from "../lib/manage";

/** A management tab whose screen is not built yet. */
export function ManageTabPlaceholder({ tab }: { tab: ManageTab }) {
  const t = useTranslations("manage.shell");
  return (
    <div className="mx-auto flex max-w-page flex-col gap-3 px-4 py-8 lg:px-10">
      <h2 className="font-display text-section font-extrabold text-navy-600 uppercase italic">
        {t(`tabs.${tab}`)}
      </h2>
      <p className="text-muted">{t("comingSoon")}</p>
    </div>
  );
}
