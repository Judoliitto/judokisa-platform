import type { Services } from "../route.ts";

/** The registration eligibility writer (slice 4) is deferred. */
export const deferredCompetitionIntegrations: Pick<Services, "recheckEligibility"> = {
  recheckEligibility: () => Promise.resolve(),
};
