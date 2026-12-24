// The cards of My people (features/delegations.md §5; the mockup F4-people and F4-request-*):
// the caller, the persons they act for, and their own guardian requests.
import {
  Button,
  PersonCard,
  PersonCardSection,
  StatusBadge,
  type PersonCardLink,
  type StatusTone,
} from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { formatFinnishDay } from "../../lib/dates";
import {
  fullName,
  gradeParts,
  personPath,
  stepDownText,
  type FamilyPerson,
  type GuardianRequest,
  type MyPerson,
} from "../../lib/my-people";
import { myRegistrationsPath } from "../../lib/my-registrations";
import { pathInLocale } from "../../i18n/locale";
import { whoCanActPath } from "../../lib/navigation";

/** The own-login invitation on a card: what its buttons do and what has just happened. */
export interface InvitationControls {
  onInvite: (entry: MyPerson) => void;
  onRenew: (entry: MyPerson) => void;
  onRevoke: (entry: MyPerson) => void;
  isRenewing: boolean;
  message?: string | undefined;
}

export const inviteButtonId = (personId: string) => `invite-${personId}`;

function Chip({ tone, children }: { tone: StatusTone; children: string }) {
  return (
    <StatusBadge tone={tone} variant="chip">
      {children}
    </StatusBadge>
  );
}

/** "s. 14.3.2017 · Vantaan Jukara · 6. kyu", with what there is. */
function useDetails({ dateOfBirth, clubs, judoGrade }: FamilyPerson): string | undefined {
  const t = useTranslations("myPeople");
  const grade = gradeParts(judoGrade);
  const parts = [
    dateOfBirth && t("born", { date: formatFinnishDay(dateOfBirth) }),
    ...clubs.map((club) =>
      club.status === "requested" ? t("clubRequested", { name: club.name }) : club.name,
    ),
    grade && t(grade.kind, { number: grade.number }),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function useLinks(profileHref: string, name: string, actingHref?: string): PersonCardLink[] {
  const t = useTranslations("myPeople");
  const locale = useLocale() === "en" ? "en" : "fi";
  return [
    // One list for everyone the caller registers, so each card's link leads to it.
    { href: myRegistrationsPath(locale), label: t("registrations") },
    { href: profileHref, label: t("profile") },
    ...(actingHref ? [{ href: actingHref, label: t("whoCanAct") }] : []),
  ].map((link) => ({ ...link, accessibleName: `${link.label}: ${name}` }));
}

export function MeCard({ person }: { person: FamilyPerson }) {
  const t = useTranslations("myPeople");
  const locale = useLocale() === "en" ? "en" : "fi";
  const name = fullName(person);
  return (
    <PersonCard
      name={name}
      details={useDetails(person)}
      badge={<Chip tone="info">{t("me")}</Chip>}
      links={useLinks(pathInLocale("/omat/tiedot", locale), name)}
    />
  );
}

export function ChildCard({
  entry,
  onStepDown,
  invitation,
}: {
  entry: MyPerson;
  onStepDown: (entry: MyPerson) => void;
  invitation: InvitationControls;
}) {
  const t = useTranslations("myPeople");
  const locale = useLocale() === "en" ? "en" : "fi";
  const { person, relationship, hasAccount, accountEmail, claimInvitation, actions } = entry;
  const name = fullName(person);
  const inviteText = useTranslations("invitation");
  const canInvite = actions.includes("invite_to_own_login");
  const canRevoke = actions.includes("revoke_invitation");
  return (
    <PersonCard
      name={name}
      details={useDetails(person)}
      badge={<Chip tone="success">{t(`relationship.${relationship}`)}</Chip>}
      links={useLinks(personPath(person.id, locale), name, whoCanActPath(locale, person.id))}
      footer={
        actions.includes("step_down") && (
          <Button
            variant="text"
            aria-label={`${t(stepDownText(relationship, "button"))}: ${name}`}
            onPress={() => {
              onStepDown(entry);
            }}
          >
            {t(stepDownText(relationship, "button"))}
          </Button>
        )
      }
    >
      {hasAccount ? (
        <PersonCardSection
          address={accountEmail ?? undefined}
          {...(invitation.message && { message: invitation.message })}
        >
          {t("hasLogin", { name: person.firstName })}
        </PersonCardSection>
      ) : claimInvitation ? (
        <PersonCardSection
          {...(invitation.message && { message: invitation.message })}
          status={<Chip tone="warning">{t("invitePending")}</Chip>}
          address={claimInvitation.email}
          note={t("inviteUntil", {
            name: person.firstName,
            date: formatFinnishDay(claimInvitation.expiresAt),
          })}
          {...((canInvite || canRevoke) && {
            actions: (
              <>
                {canInvite && (
                  <Button
                    id={inviteButtonId(person.id)}
                    variant="secondary"
                    isPending={invitation.isRenewing}
                    aria-label={`${inviteText("renew")}: ${name}`}
                    onPress={() => {
                      invitation.onRenew(entry);
                    }}
                  >
                    {inviteText("renew")}
                  </Button>
                )}
                {canRevoke && (
                  <Button
                    variant="danger-outline"
                    aria-label={`${inviteText("revoke")}: ${name}`}
                    onPress={() => {
                      invitation.onRevoke(entry);
                    }}
                  >
                    {inviteText("revoke")}
                  </Button>
                )}
              </>
            ),
          })}
        />
      ) : (
        <PersonCardSection
          {...(invitation.message && { message: invitation.message })}
          {...(canInvite && {
            actions: (
              <Button
                id={inviteButtonId(person.id)}
                variant="secondary"
                aria-label={`${inviteText("invite")}: ${name}`}
                onPress={() => {
                  invitation.onInvite(entry);
                }}
              >
                {inviteText("invite")}
              </Button>
            ),
          })}
        >
          {t("noLogin")}
        </PersonCardSection>
      )}
    </PersonCard>
  );
}

const REQUEST_TONES = { pending: "warning", rejected: "error", expired: "neutral" } as const;

/** Only what the caller typed and the state of the request (BR-ID-031). */
export function RequestCard({
  request,
  onCancel,
}: {
  request: GuardianRequest;
  onCancel: (request: GuardianRequest) => void;
}) {
  const t = useTranslations("myPeople");
  const { state, expiresAt, canCancel } = request;
  const name = fullName(request);
  return (
    <PersonCard
      name={name}
      details={t("guardianRequest")}
      badge={<Chip tone={REQUEST_TONES[state]}>{t(`request.${state}`)}</Chip>}
    >
      <PersonCardSection
        note={
          state === "pending"
            ? t("request.openUntil", { date: formatFinnishDay(expiresAt) })
            : t("request.contact")
        }
        {...(canCancel && {
          actions: (
            <Button
              variant="danger-outline"
              aria-label={`${t("cancel.button")}: ${name}`}
              onPress={() => {
                onCancel(request);
              }}
            >
              {t("cancel.button")}
            </Button>
          ),
        })}
      >
        {t(`request.${state}Text`)}
      </PersonCardSection>
    </PersonCard>
  );
}
