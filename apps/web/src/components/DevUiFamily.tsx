// The family components (design-system.md §5) in the catalogue at /_dev/ui.
// People and clubs from sample-data.md.
import {
  CountBadge,
  Button,
  Notice,
  PeopleRow,
  PeopleSection,
  PersonCard,
  PersonCardGrid,
  PersonCardSection,
  PersonLinkRow,
  ReadOnlyField,
  StatusBadge,
  type StatusTone,
} from "@judokisa/ui";
import { useTranslations } from "use-intl";

const SANNA = "Sanna Lehtinen";
const EETU = "Eetu Lehtinen";
const IIDA = "Iida Lehtinen";
const OONA = "Oona Lehtinen";
const TIINA = "Tiina Koskinen";
const AINO = "Aino Koskinen";
const CLUB = "Vantaan Jukara";

export function DevUiFamily({ pathname }: { pathname: string }) {
  const t = useTranslations("devUi.family");
  const omat = useTranslations("omat");
  const badge = (tone: StatusTone, label: string) => (
    <StatusBadge tone={tone} variant="chip">
      {label}
    </StatusBadge>
  );
  const guardian = () => badge("success", t("guardian"));
  const danger = (label: string, name: string) => (
    <Button variant="danger-outline" aria-label={`${label}: ${name}`}>
      {label}
    </Button>
  );
  const links = (name: string) =>
    [t("registrations"), t("profile")].map((label, index) => ({
      href: `${pathname}#${String(index)}-${encodeURIComponent(name)}`,
      label,
      accessibleName: `${label}: ${name}`,
    }));
  const invitation = (message?: string) => (
    <PersonCardSection
      message={message}
      status={badge("warning", t("invitePending"))}
      address="eetu.lehtinen@example.com"
      note={t("inviteUntil")}
      actions={
        <>
          <Button variant="secondary" aria-label={`${t("renew")}: ${EETU}`}>
            {t("renew")}
          </Button>
          {danger(t("revoke"), EETU)}
        </>
      }
    />
  );
  const request = (tone: StatusTone, state: string, text: string, note: string, cancel = false) => (
    <PersonCard
      headingLevel={3}
      name={OONA}
      details={t("guardianRequest")}
      badge={badge(tone, state)}
    >
      <PersonCardSection note={note} {...(cancel && { actions: danger(t("cancelRequest"), OONA) })}>
        {text}
      </PersonCardSection>
    </PersonCard>
  );

  return (
    <div className="flex flex-col gap-6">
      <PersonCardGrid>
        <PersonCard
          headingLevel={3}
          name={SANNA}
          details="s. 14.6.1985"
          badge={badge("info", t("me"))}
          links={links(SANNA)}
        />
        <PersonCard
          headingLevel={3}
          name={EETU}
          details={`s. 14.3.2017 · ${CLUB} · 6. kyu`}
          badge={guardian()}
          links={links(EETU)}
        >
          <PersonCardSection
            actions={
              <Button variant="secondary" aria-label={`${t("invite")}: ${EETU}`}>
                {t("invite")}
              </Button>
            }
          >
            {t("noLogin")}
          </PersonCardSection>
        </PersonCard>
        <PersonCard
          headingLevel={3}
          name={IIDA}
          details={`s. 2.8.2012 · ${CLUB} · 3. kyu`}
          badge={guardian()}
          links={links(IIDA)}
        >
          <PersonCardSection address="iida.lehtinen@example.com">{t("hasLogin")}</PersonCardSection>
        </PersonCard>
        <PersonCard headingLevel={3} name={EETU} badge={guardian()}>
          {invitation()}
        </PersonCard>
        <PersonCard headingLevel={3} name={EETU} badge={guardian()}>
          {invitation(t("renewed"))}
        </PersonCard>
        {request("warning", t("pending"), t("pendingText"), t("pendingUntil"), true)}
        {request("error", t("rejected"), t("rejectedText"), t("contact"))}
        {request("neutral", t("expired"), t("expiredText"), t("contact"))}
      </PersonCardGrid>

      <div className="flex max-w-phone flex-col gap-4">
        <PeopleSection headingLevel={3} title={t("requests")} emptyText={t("noRequests")}>
          <PeopleRow
            avatar
            attention
            name={TIINA}
            details={t("asksGuardian", { name: AINO })}
            badge={badge("warning", t("awaitsYou"))}
            actions={
              <>
                <Button aria-label={`${t("approve")}: ${TIINA}`}>{t("approve")}</Button>
                {danger(t("reject"), TIINA)}
              </>
            }
          >
            {t("guardianMay")}
          </PeopleRow>
        </PeopleSection>
        <Notice tone="info" size="compact" title={t("under13")}>
          {t("under13Text")}
        </Notice>
        <PeopleSection headingLevel={3} title={t("guardians")} emptyText={t("noGuardians")}>
          <PeopleRow avatar name={SANNA} badge={guardian()} explanation={t("guardianStays")} />
        </PeopleSection>
        <PeopleSection
          headingLevel={3}
          title={t("coaches")}
          explanation={t("guardianManages")}
          emptyText={t("noCoaches")}
        />
        <PeopleSection headingLevel={3} title={t("representatives")} emptyText={t("noClubs")}>
          <PeopleRow name={CLUB} details={t("noRepresentative")} />
        </PeopleSection>
        <PersonLinkRow href={pathname} name={AINO} details="Seinäjoen JS" />
        <CountBadge count={2} label={omat("pendingDecisions", { count: 2 })} />
        <ReadOnlyField
          label={t("birthDate")}
          value="14.3.2017"
          emptyText="—"
          reason={t("onlyAdmin")}
        />
      </div>
    </div>
  );
}
