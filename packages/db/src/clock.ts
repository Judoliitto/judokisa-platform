// The one injectable clock (developer-experience.md §5.5). All code reads the time from a
// Clock it is given, never from `new Date()` or `Date.now()` directly, so tests and local
// stacks can move time forward (a competitor turning 18, a deadline closing).
import { assertDevFeatureAllowed, type Env } from "./environment.ts";

export interface Clock {
  now(): Date;
}

/** The real time. The only clock allowed in staging and production. */
export const systemClock: Clock = {
  now: () => new Date(),
};

/** A clock for tests: stands still until it is set or advanced. */
export interface TestClock extends Clock {
  set(at: Date): void;
  advance(milliseconds: number): void;
}

export function testClock(at: Date): TestClock {
  let current = at.getTime();
  return {
    now: () => new Date(current),
    set: (next) => {
      current = next.getTime();
    },
    advance: (milliseconds) => {
      current += milliseconds;
    },
  };
}

/** A clock that starts at the given time and then runs at normal speed. */
export function shiftedClock(startAt: Date, base: Clock = systemClock): Clock {
  const offset = startAt.getTime() - base.now().getTime();
  return { now: () => new Date(base.now().getTime() + offset) };
}

/**
 * The clock for a running service. JUDOKISA_CLOCK (an ISO 8601 time with a UTC offset, e.g.
 * 2027-03-01T23:59:00+02:00) starts the clock at that time; it is refused at start-up outside
 * local and preview stacks (BR-DEV-005).
 */
export function clockFromEnv(env: Env, base: Clock = systemClock): Clock {
  const setting = env["JUDOKISA_CLOCK"];
  if (setting === undefined || setting === "") return base;
  assertDevFeatureAllowed(env, "JUDOKISA_CLOCK");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(setting)) {
    throw new Error("JUDOKISA_CLOCK must be an ISO 8601 time with a UTC offset");
  }
  const startAt = new Date(setting);
  if (Number.isNaN(startAt.getTime())) throw new Error("JUDOKISA_CLOCK is not a valid time");
  return shiftedClock(startAt, base);
}
