// An entry's status and flags as chips, in words (BR-UI-009). Flags never block anything
// (features/registration-organizers.md BR-REG-102).
import { StatusBadge, type StatusTone } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import type { CompetitionEntry, EntryStatus } from "../../lib/organizer-entries";

const TONES: Record<EntryStatus, StatusTone> = {
  registered: "success",
  waitlisted: "warning",
  pending_confirmation: "warning",
  withdrawn: "neutral",
  removed: "neutral",
};

export function EntryChips({
  entry,
  withStatus = false,
}: {
  entry: CompetitionEntry;
  withStatus?: boolean;
}) {
  const t = useTranslations("manage.competitors");
  return (
    <>
      {withStatus && (
        <StatusBadge tone={TONES[entry.status]} variant="chip">
          {entry.status === "waitlisted" && entry.queuePosition !== null
            ? t("queuedAt", { position: entry.queuePosition })
            : t(`statusName.${entry.status}`)}
        </StatusBadge>
      )}
      {entry.flags.map((flag) => (
        <StatusBadge key={flag} tone="warning" variant="chip">
          {t(`flag.${flag}`)}
        </StatusBadge>
      ))}
    </>
  );
}
