// An entry's status in words (domain-model.md §10.2), the same on Omat and My registrations.
import { StatusBadge, type StatusTone } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import type { Entry } from "../../lib/my-registrations";

const TONES: Record<Entry["status"], StatusTone> = {
  registered: "success",
  waitlisted: "warning",
  pending_confirmation: "warning",
  withdrawn: "neutral",
  removed: "neutral",
};

export function EntryBadge({ entry }: { entry: Entry }) {
  const t = useTranslations("registration");
  const mine = useTranslations("myRegistrations");
  const { status, queuePosition } = entry;
  return (
    <StatusBadge tone={TONES[status]} variant="chip">
      {status === "registered"
        ? t("registered")
        : status === "waitlisted" && queuePosition !== null
          ? t("queuePosition", { position: String(queuePosition) })
          : mine(`status.${status}`)}
    </StatusBadge>
  );
}
