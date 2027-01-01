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

/**
 * The component of `part` when it is `wanted`, and undefined until its code has arrived.
 * `onFailure` is called if it can't be loaded, e.g. without a connection: unlike with React's
 * own `lazy`, the rest of the page stays.
 */
export function useLazyPart<T>(
  part: LazyPart<T>,
  wanted: boolean,
  onFailure?: () => void,
): T | undefined {
  const [, setLoaded] = useState(false);
  const failed = useEffectEvent(() => onFailure?.());
  useEffect(() => {
    if (!wanted || part.current) return;
    let active = true;
    part.load().then(
      () => {
        if (active) setLoaded(true);
      },
      () => {
        if (active) failed();
      },
    );
    return () => {
      active = false;
    };
  }, [part, wanted]);
  return wanted ? part.current : undefined;
}
