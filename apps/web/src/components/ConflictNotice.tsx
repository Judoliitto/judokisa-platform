import { Button, Notice } from "@judokisa/ui";
import { useTranslations } from "use-intl";

/** "Someone else saved first" (F8-setup-conflict, AC-API-002): nothing was saved; reload. */
export function ConflictNotice({ onReload }: { onReload: () => void }) {
  const t = useTranslations("manage.shell.conflict");
  return (
    <Notice
      tone="error"
      size="compact"
      title={t("title")}
      actions={
        <Button variant="secondary" onPress={onReload}>
          {t("reload")}
        </Button>
      }
      isLive
    >
      {t("text")}
    </Notice>
  );
}
