// The registration state in words for the competition header's chip and the link preview:
// the same texts as the calendar card (features/competitions.md §5).
import { useTranslations } from "use-intl";
import type { RegistrationView } from "./competition.ts";
import { openUntil } from "./calendar.ts";
import { formatFinnishDay } from "./dates.ts";

export function useRegistrationChip(view: RegistrationView, now: Date): string {
  const t = useTranslations("calendar");
  const until = view.kind === "open" ? openUntil(view.closesAt, now) : null;
  switch (view.kind) {
    case "cancelled":
      return t("cancelled");
    case "completed":
      return t("completed");
    case "open":
      return until ? t("registrationOpen", { date: until }) : t("registrationOpenUndated");
    case "full":
      return t("registrationFull");
    case "not_open_yet":
      return view.opensAt
        ? t("registrationNotOpenYet", { date: formatFinnishDay(view.opensAt) })
        : t("registrationClosed");
    default:
      return t("registrationClosed");
  }
}
