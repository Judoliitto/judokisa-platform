// The registration components (design-system.md §5) in the catalogue at /_dev/ui.
// People and competitions from sample-data.md.
import { useState } from "react";
import {
  ActingFor,
  ActionBar,
  Avatar,
  Button,
  Card,
  CardRow,
  CategoryChooser,
  Link,
  Notice,
  PersonPicker,
  StatusBadge,
  Steps,
} from "@judokisa/ui";
import { useTranslations } from "use-intl";

const SANNA = "Sanna Lehtinen";
const EETU = "Eetu Lehtinen";
const IIDA = "Iida Lehtinen";
const CLUB = "Vantaan Jukara";

export function DevUiF4({ pathname }: { pathname: string }) {
  const t = useTranslations("devUi.f4");
  const [chosen, setChosen] = useState<string[]>(["eetu"]);

  const chooserLabels = {
    label: t("category"),
    placeholder: t("chooseCategory"),
    eligibleGroup: t("eligible"),
    otherGroup: t("other"),
    proposed: t("proposed"),
    warningTitle: t("warningTitle"),
    waitlistTitle: t("fullTitle"),
  };
  const categories = [
    { id: "p11", label: "P11 · U11 pojat", eligible: true },
    { id: "p13", label: "P13 · U13 pojat", eligible: true, waitlistNote: t("full") },
    { id: "m21", label: "M21 · U21 miehet", eligible: false, warnings: [t("tooYoung")] },
  ];
  const persons = [
    { id: "sanna", name: SANNA, details: t("self", { year: "1985" }) },
    { id: "eetu", name: EETU, details: t("guardian", { year: "2017", club: CLUB }) },
    {
      id: "iida",
      name: IIDA,
      details: t("guardian", { year: "2012", club: CLUB }),
      mark: t("alreadyRegistered"),
      isDisabled: true,
    },
  ];
  const actions = (name: string) => (
    <>
      <Button variant="secondary" aria-label={t("changeFor", { name })}>
        {t("change")}
      </Button>
      <Button variant="danger-outline" aria-label={t("withdrawFor", { name })}>
        {t("withdraw")}
      </Button>
    </>
  );

  return (
    <div className="flex max-w-phone flex-col gap-6">
      {[0, 1, 2].map((current) => (
        <Steps
          key={current}
          label={t("stepsLabel", { number: current + 1 })}
          steps={[t("stepWho"), t("stepCategories"), t("stepConfirm")]}
          current={current}
          doneLabel={t("done")}
        />
      ))}
      <ActingFor label={t("registrant")} name={SANNA} />
      <ActingFor label={t("actingFor")} name={EETU} />

      <PersonPicker
        label={t("who")}
        description={t("whoHint")}
        persons={persons}
        value={chosen}
        onChange={setChosen}
        name="sample-persons"
        footer={<Link href={pathname}>{t("addChild")}</Link>}
      />
      <PersonPicker label={t("who")} persons={persons.slice(0, 1)} errorMessage={t("chooseOne")} />

      <Card
        headingLevel={3}
        leading={<Avatar name={EETU} />}
        title={EETU}
        details={t("personDetails", { club: CLUB })}
      >
        <div className="p-4">
          <CategoryChooser
            labels={chooserLabels}
            categories={categories}
            defaultValue="p11"
            proposedId="p11"
            proposedNote={t("savedDefault")}
            name="sample-category-proposed"
          />
        </div>
      </Card>
      <CategoryChooser
        labels={chooserLabels}
        categories={categories}
        defaultValue="m21"
        proposedId="p11"
        name="sample-category-ineligible"
      />
      <CategoryChooser
        labels={chooserLabels}
        categories={categories}
        defaultValue="p13"
        proposedId="p11"
        name="sample-category-full"
      />
      <CategoryChooser
        labels={chooserLabels}
        categories={categories.map(({ id, label }) => ({
          id,
          label,
          eligible: null,
          warnings: [t("noBirthDate")],
        }))}
        name="sample-category-unknown"
        errorMessage={t("chooseCategoryError")}
      />

      <Card headingLevel={3} emphasis title={t("review")}>
        <CardRow title={EETU} details="P11 · U11 pojat −30 kg" />
        <CardRow title={IIDA} details="T15 · U15 tytöt −44 kg" />
        <CardRow title={t("contact")} details="040 000 0001 · sanna.lehtinen@example.com" />
      </Card>

      <Notice tone="info" size="compact" title={t("confirmed")} />
      <Card
        headingLevel={3}
        title="Tampereen Talvijudo 2026"
        details="12.12.2026 · Tampere"
        note={t("changesUntil")}
      >
        <CardRow
          title={EETU}
          details="P11 · U11 pojat −30 kg"
          badge={
            <StatusBadge tone="success" variant="chip">
              {t("registered")}
            </StatusBadge>
          }
          actions={actions(EETU)}
        />
        <CardRow
          title={IIDA}
          details="T15 · U15 tytöt −44 kg"
          badge={
            <StatusBadge tone="warning" variant="chip">
              {t("waitlisted")}
            </StatusBadge>
          }
          actions={actions(IIDA)}
        />
        <CardRow title={SANNA} badge={<StatusBadge tone="error">{t("failed")}</StatusBadge>}>
          <Notice tone="error" size="compact" title={t("failedReason")} />
        </CardRow>
      </Card>
      <Card
        headingLevel={3}
        title="Lahden Marraskuun Judo 2026"
        details="22.11.2026 · Lahti"
        note={t("changesClosed")}
        noteTone="muted"
      >
        <CardRow title={EETU} details="P11 · U11 pojat −30 kg" />
      </Card>

      <ActionBar summary={t("chosen", { count: chosen.length })}>
        <Button variant="secondary">{t("back")}</Button>
        <Button>{t("confirm", { count: chosen.length })}</Button>
      </ActionBar>
    </div>
  );
}
