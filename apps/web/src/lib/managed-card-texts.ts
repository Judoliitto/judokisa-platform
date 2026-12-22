// The words of a managed competition's card, on "My competitions" and on Omat.
import { useTranslations } from "use-intl";
import type { ManagedCardTexts } from "./manage";

export function useManagedCardTexts(): ManagedCardTexts {
  const t = useTranslations("manage.shell");
  const calendar = useTranslations("calendar");
  return {
    month: (number) => calendar(`months.${String(number)}` as "months.1"),
    level: (code) => calendar(`levels.${code}` as "levels.Muu"),
    status: (status) => t(`status.${status}`),
    role: (role) => t(`roles.${role}`),
    missing: (count) => t("missing", { count }),
  };
}
