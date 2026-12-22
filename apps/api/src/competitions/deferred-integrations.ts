import type { Services } from "../route.ts";

/** Slice 3: the outbox (#212) and registration eligibility writer (slice 4) are deferred. */
export const deferredCompetitionIntegrations: Pick<
  Services,
  "recordPublishedCancellation" | "recheckEligibility"
> = {
  recordPublishedCancellation: () => Promise.resolve(),
  recheckEligibility: () => Promise.resolve(),
};
