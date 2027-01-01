import { useEffect, useEffectEvent, useState } from "react";

/** A component whose code isn't loaded with the page, so that the page's buttons work sooner. */
export interface LazyPart<T> {
  /** The component, once its code is here. */
  current: T | undefined;
  /** Gets the code, once; again after a failure. */
  load: () => Promise<void>;
}

export function lazyPart<T>(get: () => Promise<T>): LazyPart<T> {
  let loading: Promise<void> | undefined;
  const part: LazyPart<T> = {
    current: undefined,
    load: () =>
      (loading ??= get().then(
        (loaded) => {
          part.current = loaded;
        },
        (error: unknown) => {
          loading = undefined;
          throw error;
        },
      )),
  };
  return part;
}

const LONGEST_WAIT_MS = 30_000;

/**
 * The component of `part` when it is `wanted`, and undefined until its code has arrived.
 * If it can't be loaded, e.g. without a connection, the rest of the page stays, unlike with
 * React's own `lazy`. `onFailure` is then called, for a part that the reader can ask for again;
 * without it, loading is tried again after 1 s, 2 s and so on, until it succeeds.
 */
export function useLazyPart<T>(
  part: LazyPart<T>,
  wanted: boolean,
  onFailure?: () => void,
): T | undefined {
  const [, setLoaded] = useState(false);
  const failed = useEffectEvent((attempt: number, tryAgain: () => void) => {
    if (onFailure) {
      onFailure();
      return undefined;
    }
    return setTimeout(tryAgain, Math.min(1000 * 2 ** (attempt - 1), LONGEST_WAIT_MS));
  });
  useEffect(() => {
    if (!wanted || part.current) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) => {
      part.load().then(
        () => {
          if (active) setLoaded(true);
        },
        () => {
          if (!active) return;
          timer = failed(attempt, () => {
            load(attempt + 1);
          });
        },
      );
    };
    load(1);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [part, wanted]);
  return wanted ? part.current : undefined;
}
