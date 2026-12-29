// Asks before a date of birth moves the person across 13 or 18 (features/admin.md BR-ADM-006).
// It only tells what follows: the rights change with the date, and nothing here can keep them.
import { ConfirmDialog, ValueChange } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { activeOf, ageOn, agePoints, type AgeChange, type UserPage } from "../../lib/admin-person";
import { finnishDate } from "../../lib/profile";
import { fullName } from "../../lib/who-can-act";

export function AgeChangeDialog({
  page,
  next,
  change,
  today,
  isPending,
  onCancel,
  onConfirm,
}: {
  page: UserPage;
  /** The new date of birth, "yyyy-mm-dd". */
  next: string;
  change: AgeChange;
  today: string;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("admin.person.ageChange");
  const locale = useLocale();
  const { person, delegates } = page;
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  const guardians = activeOf(delegates, "guardian").map((link) => fullName(link.person));
  const values = { names: list.format(guardians), count: guardians.length };
  const side = (label: string, date: string | null) => ({
    label,
    value: date === null ? t("missing") : finnishDate(date),
    detail: date === null ? undefined : t("years", { count: ageOn(date, today) }),
  });

  return (
    <ConfirmDialog
      isOpen
      onOpenChange={onCancel}
      tone="danger"
      confirmVariant="primary"
      title={t(
        change.to === "teen" && change.from === "adult" ? "title.minor" : `title.${change.to}`,
      )}
      closeLabel={t("close")}
      cancelLabel={t("back")}
      confirmLabel={t("confirm")}
      isPending={isPending}
      onConfirm={onConfirm}
    >
      <p>{t("check", { name: fullName(person) })}</p>
      <ValueChange before={side(t("now"), person.dateOfBirth)} after={side(t("new"), next)} />
      <div className="flex flex-col gap-1">
        <p className="font-bold">{t("happens")}</p>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {agePoints(change, page).map((point) => (
            <li key={point}>{t(`points.${point}`, values)}</li>
          ))}
        </ul>
      </div>
    </ConfirmDialog>
  );
}
