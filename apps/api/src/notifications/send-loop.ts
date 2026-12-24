// Starts the sending from the API process, every second. Only locally: on Lambda a process is
// frozen between requests, so something else starts it there (ADR-0012 §2, #212).
import { errorFields, type Logger } from "@judokisa/log";
import type { Sender } from "./sender.ts";

const everyMs = 1_000;
/** After an error, e.g. when the database is down, so that the log doesn't fill. */
const afterErrorMs = 10_000;

export function startSending(sender: Sender, log: Logger): { readonly stop: () => Promise<void> } {
  const stopping = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let run = Promise.resolve();

  const next = (delayMs: number) => {
    if (stopping.signal.aborted) return;
    timer = setTimeout(() => {
      run = once();
    }, delayMs);
  };
  // The next run is set only when this one has ended, so two never overlap.
  const once = async () => {
    try {
      await sender.sendDue(stopping.signal);
      next(everyMs);
    } catch (error) {
      log.error("messages.run_failed", errorFields(error));
      next(afterErrorMs);
    }
  };
  next(0);
  return {
    /** Lets the message that is being sent finish. */
    stop: () => {
      stopping.abort();
      clearTimeout(timer);
      return run;
    },
  };
}
