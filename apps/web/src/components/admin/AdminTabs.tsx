import { TabNav, type CountBadgeProps } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import type { Locale } from "../../i18n/locale";
import { adminPath, adminRequestsPath } from "../../lib/navigation";

export function AdminTabs({
  locale,
  pathname,
  requestsCount,
}: {
  locale: Locale;
  pathname: string;
  requestsCount: CountBadgeProps;
}) {
  const t = useTranslations("admin");
  const requests = adminRequestsPath(locale);
  const viewingRequests = pathname.replace(/\/+$/, "") === requests;

  return (
    <TabNav
      label={t("navigation")}
      overflow="scroll"
      items={[
        { href: adminPath(locale), label: t("users.title"), current: !viewingRequests },
        {
          href: requests,
          label: t("requests.title"),
          current: viewingRequests,
          count: requestsCount,
        },
      ]}
    />
  );
}
