// The management components (design-system.md §5) in the catalogue at /_dev/ui.
import { useState } from "react";
import {
  AVATAR_NAMES,
  Avatar,
  BELT_COLOURS,
  BilingualField,
  Button,
  Checkbox,
  CompetitionCard,
  ConfirmDialog,
  DateTimeField,
  Dialog,
  Notice,
  RadioGroup,
  ReadOnlyField,
  ReadOnlyNote,
  ReorderableList,
  SectionNav,
  Skeleton,
  TabNav,
  Switch,
  Table,
  TextArea,
  TextField,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";

export function DevUiF8({ pathname, today }: { pathname: string; today: string }) {
  const t = useTranslations("devUi.f8");
  const avatar = useTranslations("avatar");
  const dateField = useTranslations("dateField");
  const month = useTranslations("calendar.months");
  const locale = useLocale();
  const [dialog, setDialog] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [order, setOrder] = useState(["P15", "T15", "M"]);

  return (
    <div className="flex max-w-phone flex-col gap-6">
      <Checkbox label={t("checkbox")} description={t("hint")} defaultSelected />
      <Checkbox label={t("checkbox")} errorMessage={t("error")} />
      <RadioGroup
        label={t("radio")}
        defaultValue="a"
        options={[
          { value: "a", label: t("optionA"), description: t("hint") },
          { value: "b", label: t("optionB") },
        ]}
      />
      <RadioGroup
        label={t("pictures")}
        variant="pictures"
        defaultValue="fox"
        options={AVATAR_NAMES.map((name) => ({
          value: name,
          label: avatar(`names.${name}`),
          picture: <Avatar name="Leena Virtanen" size="lg" avatar={name} avatarBelt="blue" />,
        }))}
      />
      <Switch label={t("switch")} description={t("hint")} defaultSelected />
      <TextArea label={t("textArea")} name="sample-textarea" rows={3} />
      <TextField
        label={t("affix")}
        name="sample-affix"
        textBefore="judokisa.fi/kilpailut/"
        defaultValue="espoo"
        successText={t("accepted")}
      />
      <DateTimeField
        label={t("dateTime")}
        dateLabel={t("date")}
        timeLabel={t("time")}
        dateName="sample-datetime-date"
        timeName="sample-datetime-time"
        timeText={t("timeText")}
        locale={locale}
        minValue="2000-01-01"
        maxValue={today}
        calendarLabels={{
          open: dateField("open"),
          month: dateField("month"),
          year: dateField("year"),
          previousMonth: dateField("previousMonth"),
          nextMonth: dateField("nextMonth"),
        }}
      />
      <BilingualField
        label={t("bilingual")}
        finnish={{ name: "sample-fi", label: t("finnish") }}
        english={{ name: "sample-en", label: t("english") }}
        optionalText={t("optional")}
        missingHint={t("missingHint")}
      />
      <ReadOnlyNote>{t("readOnlyNote")}</ReadOnlyNote>
      <ReadOnlyField label={t("textArea")} value="Espoo" emptyText={t("notSet")} />
      <ReadOnlyField label={t("textArea")} emptyText={t("notSet")} />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          onPress={() => {
            setDialog(true);
          }}
        >
          {t("openDialog")}
        </Button>
        <Button
          variant="secondary"
          onPress={() => {
            setConfirm(true);
          }}
        >
          {t("openConfirm")}
        </Button>
      </div>
      <Dialog
        isOpen={dialog}
        onOpenChange={setDialog}
        title={t("dialogTitle")}
        closeLabel={t("close")}
        actions={
          <Button
            onPress={() => {
              setDialog(false);
            }}
          >
            {t("close")}
          </Button>
        }
      >
        <p>{t("hint")}</p>
      </Dialog>
      <ConfirmDialog
        isOpen={confirm}
        onOpenChange={setConfirm}
        title={t("confirmTitle")}
        closeLabel={t("close")}
        cancelLabel={t("cancel")}
        confirmLabel={t("confirm")}
        tone="danger"
        typed={{
          expected: "Espoo",
          label: t("typedLabel"),
          hint: t("typedHint", { text: "Espoo" }),
          matchText: t("accepted"),
        }}
        onConfirm={() => {
          setConfirm(false);
        }}
      >
        <p>{t("hint")}</p>
      </ConfirmDialog>
      <Notice tone="warning" size="compact" title={t("error")}>
        {t("hint")}
      </Notice>
      <SectionNav
        label={t("sections")}
        items={[
          { href: "#sample-a", label: t("optionA"), marker: t("missing") },
          { href: "#sample-b", label: t("optionB") },
        ]}
      />
      <Table
        caption={t("table")}
        columns={[
          { key: "name", header: t("name"), isRowHeader: true },
          { key: "count", header: t("count"), align: "end" },
        ]}
        rows={[{ id: "1", cells: { name: "P15", count: 12 } }]}
      />
      <ReorderableList
        label={t("list")}
        items={order.map((id) => ({ id, name: id, content: id }))}
        onReorder={setOrder}
        labels={{
          moveUp: (name) => t("moveUp", { name }),
          moveDown: (name) => t("moveDown", { name }),
          moved: (name, position, count) => t("moved", { name, position, count }),
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name="Leena Virtanen" />
        <Avatar name="Leena Virtanen" size="sm" />
        <Avatar name="Leena Virtanen" size="lg" />
        <Avatar name="Leena Virtanen" size="xl" />
      </div>
      {AVATAR_NAMES.map((name) => (
        <div key={name} className="flex flex-col gap-3">
          {(["xl", "sm"] as const).map((size) => (
            <div key={size} className="flex flex-wrap items-center gap-2">
              {BELT_COLOURS.map((belt) => (
                <Avatar
                  key={belt}
                  name="Leena Virtanen"
                  size={size}
                  avatar={name}
                  avatarBelt={belt}
                  label={avatar("label", {
                    name: avatar(`names.${name}`),
                    belt: avatar(`belts.${belt}`),
                  })}
                />
              ))}
            </div>
          ))}
          <div className="flex items-center gap-2">
            <Avatar name="Leena Virtanen" size="lg" avatar={name} avatarBelt="blue" />
            <Avatar name="Leena Virtanen" size="md" avatar={name} avatarBelt="blue" />
          </div>
        </div>
      ))}
      <TabNav
        label={t("tabs")}
        overflow="scroll"
        items={[1, 2, 3, 4, 5].map((number) => ({
          href: `${pathname}#tab-${String(number)}`,
          label: t("tab", { number }),
          current: number === 1,
        }))}
      />
      <ul className="divide-y divide-line border-b border-line">
        <li>
          <CompetitionCard
            href={pathname}
            name="Espoon Kevätjudo 2027"
            details="la 13.3.2027 · Espoo"
            dateBlock={{ day: "13", month: month("3") }}
            status={{ tone: "neutral", label: t("draft") }}
            warning={t("missing")}
          />
        </li>
      </ul>
      <Skeleton label={t("loading")} rows={2} />
    </div>
  );
}
