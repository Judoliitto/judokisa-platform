import { useEffect, useRef, useState } from "react";
import { Button as AriaButton } from "react-aria-components";
import { Play } from "./icons.ts";

export interface VideoPlayerProps {
  /** The player address from the API (`embedUrl`): youtube-nocookie.com or player.vimeo.com. */
  embedUrl: string;
  /** Short label on the placeholder, e.g. "Tatami 1". */
  label: string;
  /** The start button's accessible name, e.g. "Käynnistä tatami 1:n lähetys". */
  startLabel: string;
  /** The player's accessible name once loaded (the iframe's `title`), e.g. "Tatami 1, video". */
  playerTitle: string;
  /** What starting it does, e.g. "Video ladataan YouTubesta, kun käynnistät sen." */
  notice: string;
}

/** Starts playing at once: the viewer has already pressed play on our placeholder. */
function autoplayUrl(embedUrl: string): string {
  const url = new URL(embedUrl);
  url.searchParams.set("autoplay", "1");
  return url.toString();
}

/**
 * A click-to-load video (BR-PRV-013, Q51). Until the viewer starts it, it shows a first-party
 * placeholder and makes no request to the video service, so the page sets no third-party cookies.
 * Starting it replaces the placeholder with the service's player, which then takes focus.
 */
export function VideoPlayer({
  embedUrl,
  label,
  startLabel,
  playerTitle,
  notice,
}: VideoPlayerProps) {
  const [started, setStarted] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (started) frame.current?.focus();
  }, [started]);

  return (
    // The focus ring sits outside the box, on the page background: no overflow clipping here.
    // The 16:9 ratio is a minimum: an empty 16:9 box and the placeholder share one grid cell,
    // so a placeholder that needs more height (large text) grows the box.
    <div className="relative grid w-full grid-cols-1 bg-video-offline before:col-start-1 before:row-start-1 before:aspect-video">
      {started ? (
        <iframe
          ref={frame}
          src={autoplayUrl(embedUrl)}
          title={playerTitle}
          className="absolute inset-0 size-full border-0"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        // Label and notice stay in the flow, so large text grows the box instead of overlapping.
        <AriaButton
          aria-label={startLabel}
          onPress={() => {
            setStarted(true);
          }}
          className="group col-start-1 row-start-1 flex w-full cursor-pointer flex-col items-start gap-3 p-3 text-on-navy"
        >
          <span className="max-w-full skew-block bg-navy-800 px-3 py-1">
            <span className="block unskew-block font-display text-card-title font-extrabold text-on-navy uppercase italic">
              {label}
            </span>
          </span>
          <span className="flex flex-1 flex-col items-center justify-center gap-3 self-stretch pb-4">
            <span className="flex size-16 items-center justify-center rounded-full bg-navy-600 group-data-hovered:bg-navy-800 group-data-pressed:bg-navy-800">
              <Play aria-hidden="true" className="size-8 fill-current" />
            </span>
            <span className="max-w-full text-center text-meta text-on-navy-muted">{notice}</span>
          </span>
        </AriaButton>
      )}
    </div>
  );
}
