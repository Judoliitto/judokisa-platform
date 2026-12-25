// On the Categories tab, a move that was left to add a missing category or weight class
// (features/registration-organizers.md BR-REG-122, §5 "Unfinished move").
import { useEffect, useRef } from "react";
import { Button, Notice } from "@judokisa/ui";
import { useNavigate } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { manageCompetitionPath } from "../../lib/manage";
import { useManagedCompetition } from "../../lib/managed-competition";

export function UnfinishedMove() {
  const t = useTranslations("manage.categories.unfinished");
  const locale = useLocale();
  const navigate = useNavigate();
  const { competition, move } = useManagedCompetition();
  const region = useRef<HTMLElement>(null);

  // Coming from the dialog, the focus is on what says why the organizer is here. After the
  // dialog has given the focus back.
  useEffect(() => {
    if (!move.isArriving) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        region.current?.focus();
        move.arrived();
      });
    });
  }, []);

  const { waiting, selection } = move;
  if (!waiting || !selection) return null;
  const ready = competition.categories.find(({ id }) => id === waiting.readyId);

  return (
    <section ref={region} tabIndex={-1} aria-label={t("label")}>
      <Notice
        tone="info"
        size="compact"
        title={t("title", { count: selection.selected.size })}
        actions={
          <Button
            variant={ready ? "primary" : "secondary"}
            onPress={() => {
              move.resumeMove(ready?.id ?? null);
              void navigate(manageCompetitionPath(competition.id, locale, "competitors"));
            }}
          >
            {t(ready ? "continue" : "back")}
          </Button>
        }
      >
        <p role="status">{ready ? t("ready", { code: ready.code }) : t("add")}</p>
      </Notice>
    </section>
  );
}
