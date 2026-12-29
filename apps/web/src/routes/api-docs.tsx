import { useEffect, useRef, useState, type ComponentType } from "react";
import { API_BASE_PATH } from "@judokisa/api-client";
import { Button, Link, Notice, Skeleton } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { browserApi } from "../lib/api";
import type { ApiDescription } from "../lib/api-viewer";
import { homePath, type PageHandle } from "../lib/navigation";

// The API's documentation (features/open-api.md §5, slice 8f). It is made in the browser from the
// description that the running API serves, so the two can't differ (BR-API-032).

export const handle: PageHandle = {
  section: "competitions",
  back: ({ locale }) => ({ href: homePath(locale), name: "nav.competitions" }),
};

type Viewer = ComponentType<{ description: ApiDescription }>;
type State =
  | { name: "loading" }
  | { name: "failed" }
  | { name: "ready"; Viewer: Viewer; description: ApiDescription };

async function load(): Promise<{ Viewer: Viewer; description: ApiDescription }> {
  const [{ default: Viewer }, { data }] = await Promise.all([
    import("../components/ApiViewer"),
    // Asks the API each time, not the browser's cache.
    browserApi.GET("/openapi.json", { cache: "no-cache" }),
  ]);
  if (!data) throw new Error("getApiDescription failed");
  return { Viewer, description: data };
}

export default function ApiDocs() {
  const t = useTranslations("apiDocs");
  const [state, setState] = useState<State>({ name: "loading" });
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let isCurrent = true;
    load().then(
      (loaded) => {
        if (isCurrent) setState({ name: "ready", ...loaded });
      },
      () => {
        if (isCurrent) setState({ name: "failed" });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [attempt]);

  return (
    <div className="flex flex-col gap-8 py-10">
      <title>{t("title")}</title>
      <meta name="description" content={t("description")} />
      <div className="mx-auto flex w-full max-w-page flex-col gap-3 px-4 lg:px-10">
        <h1
          ref={heading}
          tabIndex={-1}
          className="font-display text-display font-extrabold text-navy-600 uppercase italic"
        >
          {t("heading")}
        </h1>
        <p className="font-semibold text-navy-800">{t("intro")}</p>
        <p>
          {/* `_top` opens it in this tab, as an address of the API and not a page of the app. */}
          <Link href={`${API_BASE_PATH}/openapi.json`} target="_top">
            {t("json")}
          </Link>
        </p>
      </div>
      {state.name === "ready" ? (
        <state.Viewer description={state.description} />
      ) : (
        <div className="mx-auto w-full max-w-page px-4 lg:px-10">
          {state.name === "loading" ? (
            // Without JavaScript nothing would ever replace it.
            <div className="noscript:hidden">
              <Skeleton label={t("loading")} />
            </div>
          ) : (
            <Notice
              tone="error"
              variant="block"
              isLive
              title={t("failedTitle")}
              actions={
                <Button
                  variant="secondary"
                  onPress={() => {
                    // The button goes away with the notice, so the focus moves to the page's start.
                    heading.current?.focus();
                    setState({ name: "loading" });
                    setAttempt((count) => count + 1);
                  }}
                >
                  {t("retry")}
                </Button>
              }
            >
              {t("failedText")}
            </Notice>
          )}
        </div>
      )}
    </div>
  );
}
