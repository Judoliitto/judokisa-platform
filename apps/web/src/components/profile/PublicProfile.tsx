// The picture and the public page's visibility (features/competitor-record.md §5 "Profile"). The
// belt is the API's answer for the saved grade (BR-REC-022): it is shown, never chosen.
import { AVATAR_NAMES, Avatar, RadioGroup, ReadOnlyField, Switch } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { mayEdit, refusalReason, type Person, type ProfileDraft } from "../../lib/profile";
import { VISIBILITY_SECTION } from "../../lib/navigation";
import { ProfileSection } from "./ProfileSection";

type PublicDraft = Pick<ProfileDraft, "avatar" | "publicPageVisible">;

export function PublicProfile({
  person,
  isOwn,
  draft,
  gradeName,
  avatarError,
  headingLevel = 2,
  onChange,
}: {
  person: Person;
  isOwn: boolean;
  draft: PublicDraft;
  /** The saved grade in words; "" without one. */
  gradeName: string;
  avatarError?: string | undefined;
  headingLevel?: 2 | 3;
  onChange: (change: Partial<PublicDraft>) => void;
}) {
  const t = useTranslations("profile");
  const avatars = useTranslations("avatar");
  const name = `${person.firstName} ${person.lastName}`;
  const belt = avatars(`belts.${person.avatarBelt}`);
  const chosen = AVATAR_NAMES.find((each) => each === draft.avatar) ?? null;
  const picture = (avatar: typeof chosen, size: "sm" | "lg") => (
    <Avatar name={name} tone="solid" size={size} avatar={avatar} avatarBelt={person.avatarBelt} />
  );
  const beltText = gradeName
    ? t(isOwn ? "avatarChoice.beltOwn" : "avatarChoice.belt", { grade: gradeName, belt })
    : t("avatarChoice.noGrade");

  return (
    <>
      <ProfileSection headingLevel={headingLevel} title={t("sections.avatar")}>
        <p className="text-meta text-muted">
          {t(isOwn ? "avatarChoice.shownOwn" : "avatarChoice.shown")}
        </p>
        {mayEdit(person, "avatar") ? (
          <>
            <RadioGroup
              label={t("avatarChoice.label")}
              name="avatar"
              variant="pictures"
              value={draft.avatar}
              onChange={(avatar) => {
                onChange({ avatar });
              }}
              options={[
                { value: "", label: t("avatarChoice.initials"), picture: picture(null, "lg") },
                ...AVATAR_NAMES.map((each) => ({
                  value: each,
                  label: avatars(`names.${each}`),
                  picture: picture(each, "lg"),
                })),
              ]}
              description={beltText}
              errorMessage={avatarError}
            />
            <p className="flex items-center gap-3 text-meta text-muted">
              {picture(chosen, "sm")}
              {t("avatarChoice.preview")}
            </p>
          </>
        ) : (
          <ReadOnlyField
            label={t("avatarChoice.current")}
            value={
              <span className="flex items-center gap-3">
                {picture(person.avatar, "lg")}
                {person.avatar
                  ? avatars("label", { name: avatars(`names.${person.avatar}`), belt })
                  : t("avatarChoice.initials")}
              </span>
            }
            emptyText={t("notSet")}
            reason={t(`reasons.${refusalReason(person, "avatar")}`)}
          />
        )}
      </ProfileSection>

      <ProfileSection
        headingLevel={headingLevel}
        title={t("sections.visibility")}
        id={VISIBILITY_SECTION}
      >
        {mayEdit(person, "publicPageVisible") ? (
          <Switch
            label={t("publicPage.label")}
            description={t(isOwn ? "publicPage.hintOwn" : "publicPage.hint")}
            name="publicPageVisible"
            isSelected={draft.publicPageVisible}
            onChange={(publicPageVisible) => {
              onChange({ publicPageVisible });
            }}
          />
        ) : (
          <ReadOnlyField
            label={t("publicPage.label")}
            value={t(person.publicPageVisible ? "publicPage.on" : "publicPage.off")}
            emptyText={t("notSet")}
            reason={t(`reasons.${refusalReason(person, "publicPageVisible")}`)}
          />
        )}
      </ProfileSection>
    </>
  );
}
