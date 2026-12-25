// The Video tab (F8-video, F8-video-invalid-url): the layout of the video page and one stream
// address per tatami, saved at once with If-Match (openapi updateCompetitionVideo, BR-CMP-026,
// BR-CMP-027). The blocks next to the streams come with the info pages, not here (see the pull
// request).
import { useState } from "react";
import { Button, Notice, RadioGroup, ReadOnlyField, TextField } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { ConflictNotice } from "../components/ConflictNotice";
import { SectionFrame } from "../components/settings/Section";
import { browserApi } from "../lib/api";
import {
  draftTatami,
  checkAddress,
  invalidTatami,
  streamsOf,
  tatamiCountShown,
  type TatamiDraft,
  type VideoLayout,
  type VideoSettings,
} from "../lib/video";
import { useManagedCompetition, useVersionedSave } from "../lib/managed-competition";
import type { ManagedCompetition, SaveResult } from "../lib/manage";

export const handle = { manageTab: "video" };

type Outcome = "saved" | "invalid" | "denied" | "failed";

function outcomeOf(result: SaveResult): Outcome | null {
  switch (result.outcome) {
    case "saved":
      return "saved";
    case "invalid":
      return "invalid";
    case "denied":
      return "denied";
    case "failed":
      return "failed";
    case "conflict":
      return null;
  }
}

export default function ManageVideo() {
  const { competition } = useManagedCompetition();
  const { save, pending, conflict, reloadAfterConflict } = useVersionedSave();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  if (!competition.editRights.canEditVideo) return <VideoReadOnly competition={competition} />;

  async function saveVideo(settings: VideoSettings) {
    const result = await save((headers, ifMatch) =>
      browserApi.PUT("/competitions/{competitionKey}/video", {
        params: {
          path: { competitionKey: competition.id },
          header: { "If-Match": ifMatch },
        },
        headers,
        body: settings,
      }),
    );
    setOutcome(outcomeOf(result));
  }

  return (
    <VideoEditor
      // A saved or reloaded competition starts the editor again from what the server holds.
      key={competition.version}
      competition={competition}
      pending={pending}
      conflict={conflict}
      outcome={outcome}
      onSave={saveVideo}
      onEdit={() => {
        setOutcome(null);
      }}
      onReloadAfterConflict={() => void reloadAfterConflict()}
    />
  );
}

/** What the video page holds, for those who may open the tab but not edit it (BR-CMP-014). */
function VideoReadOnly({ competition }: { competition: ManagedCompetition }) {
  const t = useTranslations("manage.video");
  const tatami = draftTatami(competition.video.streams, tatamiCountShown(competition.tatamiCount));
  const layout = competition.video.layout === "grid" ? "layouts.grid" : "layouts.single";

  return (
    <div className="mx-auto flex max-w-page flex-col gap-8 px-4 py-8 lg:px-10">
      <SectionFrame id="video-layout" title={t("layoutHeading")} note={t("operatorOnly")}>
        <ReadOnlyField label={t("layoutLabel")} value={t(layout)} emptyText="" />
      </SectionFrame>
      <SectionFrame id="video-links" title={t("linksHeading")} note={t("operatorOnly")}>
        {tatami.length === 0 ? (
          <p>{t("noTatamiCount")}</p>
        ) : (
          tatami.map((each) => (
            <ReadOnlyField
              key={each.tatami}
              label={t("tatami", { number: each.tatami })}
              value={each.url}
              emptyText={t("noAddress")}
            />
          ))
        )}
      </SectionFrame>
    </div>
  );
}

function VideoEditor({
  competition,
  pending,
  conflict,
  outcome,
  onSave,
  onEdit,
  onReloadAfterConflict,
}: {
  competition: ManagedCompetition;
  pending: boolean;
  conflict: boolean;
  outcome: Outcome | null;
  onSave: (settings: VideoSettings) => Promise<void>;
  onEdit: () => void;
  onReloadAfterConflict: () => void;
}) {
  const t = useTranslations("manage.video");
  const count = tatamiCountShown(competition.tatamiCount);
  const [layout, setLayout] = useState<VideoLayout>(competition.video.layout);
  const [drafts, setDrafts] = useState<TatamiDraft[]>(() =>
    draftTatami(competition.video.streams, count),
  );
  // Addresses are checked when the user saves; until then a field shows no error.
  const [checked, setChecked] = useState(false);
  const invalid = checked ? invalidTatami(drafts) : [];

  function setUrl(tatami: number, url: string) {
    onEdit();
    setDrafts((previous) =>
      previous.map((draft) => (draft.tatami === tatami ? { ...draft, url } : draft)),
    );
  }

  function save() {
    setChecked(true);
    if (invalidTatami(drafts).length > 0) return;
    void onSave({ layout, streams: streamsOf(drafts) });
  }

  const layoutOptions = [
    { value: "grid", label: t("layouts.grid"), description: t("layouts.gridDescription") },
    {
      value: "single_with_selector",
      label: t("layouts.single"),
      description: t("layouts.singleDescription"),
    },
  ] satisfies { value: VideoLayout; label: string; description: string }[];

  return (
    <div className="mx-auto flex max-w-page flex-col gap-8 px-4 py-8 lg:px-10">
      {invalid.length > 0 && (
        <Notice
          tone="error"
          size="compact"
          title={t("checkFields", { count: invalid.length })}
          isLive
        >
          <ul className="flex flex-col gap-1">
            {invalid.map((tatami) => (
              <li key={tatami.tatami}>
                {t(`tatamiInvalid.${tatami.problem}`, { number: tatami.tatami })}
              </li>
            ))}
          </ul>
        </Notice>
      )}

      <section aria-labelledby="video-layout" className="flex flex-col gap-4">
        <h2
          id="video-layout"
          className="font-display text-section font-extrabold text-navy-600 uppercase italic"
        >
          {t("layoutHeading")}
        </h2>
        <RadioGroup
          label={t("layoutLabel")}
          variant="tiles"
          value={layout}
          onChange={(value) => {
            onEdit();
            setLayout(value as VideoLayout);
          }}
          options={layoutOptions}
        />
      </section>

      <section aria-labelledby="video-links" className="flex flex-col gap-4">
        <h2
          id="video-links"
          className="font-display text-section font-extrabold text-navy-600 uppercase italic"
        >
          {t("linksHeading")}
        </h2>
        <p className="text-muted">{t("linksIntro")}</p>
        {count === 0 ? (
          <p>{t("noTatami")}</p>
        ) : (
          drafts.map((draft) => {
            const refused = invalid.find((each) => each.tatami === draft.tatami);
            const check = draft.url.trim() === "" ? null : checkAddress(draft.url);
            const error = refused ? t(`invalidAddress.${refused.problem}`) : undefined;
            const provider = check && "provider" in check ? check.provider : null;
            return (
              <TextField
                key={draft.tatami}
                name={`tatami-${String(draft.tatami)}`}
                label={t("tatami", { number: draft.tatami })}
                type="text"
                inputMode="url"
                placeholder={t("placeholder")}
                value={draft.url}
                onChange={(url) => {
                  setUrl(draft.tatami, url);
                }}
                {...(error ? { errorMessage: error } : {})}
                {...(provider && !error ? { successText: provider } : {})}
              />
            );
          })
        )}
        {count > 0 && <p className="text-meta text-muted">{t("tatamiCount", { count })}</p>}
        <p className="text-meta text-muted">{t("playNote")}</p>
      </section>

      <div className="flex flex-col items-start gap-3">
        {conflict ? <ConflictNotice onReload={onReloadAfterConflict} /> : null}
        {outcome === "saved" && <p role="status">{t("saved")}</p>}
        {outcome && outcome !== "saved" && (
          <Notice tone="error" size="compact" title={t("errors.title")} isLive>
            {t(`errors.${outcome}`)}
          </Notice>
        )}
        <Button isDisabled={pending} onPress={save}>
          {t("save")}
        </Button>
      </div>
    </div>
  );
}
