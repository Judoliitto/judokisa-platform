// The file for JudoShiai on the organizers' Competitors tab (features/registration-organizers.md
// BR-REG-114 and BR-REG-120): the download, the warning when the last downloaded file is out of
// date, and the operator's import tips.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, Notice, Skeleton, finnishFromInstant } from "@judokisa/ui";
import type { components } from "@judokisa/api-client";
import { useTranslations } from "use-intl";
import { browserApi } from "../../lib/api";
import { useAuthorized } from "../../lib/authorized";

type ExportState = components["schemas"]["JudoShiaiExportState"];

/**
 * `entries` is the list as last read: the state is read again with it, so that a change made on
 * this tab shows the warning at once.
 */
export function JudoShiaiFile({
  competitionId,
  entries,
}: {
  competitionId: string;
  entries: readonly unknown[];
}) {
  const t = useTranslations("manage.competitors.judoshiai");
  const call = useAuthorized();
  const [state, setState] = useState<ExportState | "failed" | null>(null);
  const [isDownloading, setDownloading] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const [showsTips, setShowsTips] = useState(false);
  /** The latest read: an earlier one that answers late is left out. */
  const latest = useRef(0);

  const read = useCallback(async () => {
    const number = ++latest.current;
    let next: ExportState | "failed" = "failed";
    try {
      const { data } = await call((headers) =>
        browserApi.GET("/competitions/{competitionId}/judoshiai-export-state", {
          headers,
          params: { path: { competitionId } },
        }),
      );
      next = data ?? "failed";
    } catch {
      // The request never got an answer.
    }
    if (number === latest.current) setState(next);
  }, [call, competitionId]);

  useEffect(() => {
    void read();
  }, [read, entries]);

  async function download() {
    setDownloading(true);
    setFailed(false);
    try {
      const { data, response } = await call((headers) =>
        browserApi.POST("/competitions/{competitionId}/judoshiai-exports", {
          headers,
          params: { path: { competitionId } },
          parseAs: "blob",
        }),
      );
      if (response.ok && data !== undefined) {
        save(data, response.headers.get("content-disposition"));
        await read();
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    }
    setDownloading(false);
  }

  const last = typeof state === "object" ? state?.lastDownload : null;
  const at = last ? finnishFromInstant(last.downloadedAt) : null;

  return (
    <Card title={t("title")} headingLevel={3}>
      <div className="flex flex-col items-start gap-3 px-4 py-3">
        {state === null && <Skeleton label={t("loading")} />}
        {state === "failed" && (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p>{t("loadFailed")}</p>
            <Button
              variant="text"
              onPress={() => {
                setState(null);
                void read();
              }}
            >
              {t("retry")}
            </Button>
          </div>
        )}
        {typeof state === "object" && state?.outOfDate && at && (
          <Notice tone="warning" size="compact" isLive title={t("outOfDate", at)}>
            {t("outOfDateText")}
          </Notice>
        )}
        {typeof state === "object" && state !== null && (
          <p className="text-meta text-muted">
            {last && at ? t("last", { ...at, name: last.downloadedBy.name }) : t("never")}
          </p>
        )}
        <p>{t("personalData")}</p>
        {hasFailed && (
          <Notice tone="error" size="compact" isLive title={t("downloadFailed")}>
            {t("downloadFailedText")}
          </Notice>
        )}
        <Button variant="secondary" isPending={isDownloading} onPress={() => void download()}>
          {isDownloading ? t("downloading") : t("download")}
        </Button>
        <Button
          variant="text"
          aria-expanded={showsTips}
          onPress={() => {
            setShowsTips(!showsTips);
          }}
        >
          {t("tips")}
        </Button>
        {showsTips && (
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <li>{t("tipOnce")}</li>
            <li>{t("tipHeader")}</li>
            <li>{t("tipId")}</li>
            <li>{t("tipGirls")}</li>
            <li>{t("tipWeight")}</li>
            <li>{t("tipPoints")}</li>
          </ul>
        )}
      </div>
    </Card>
  );
}

/** Hands the file to the browser under the name the API gave it. */
function save(file: Blob, disposition: string | null) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = /filename="([^"]+)"/.exec(disposition ?? "")?.[1] ?? "judoshiai.csv";
  link.click();
  // Some browsers read the address only after the click has returned.
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 10_000);
}
