// "Who can act for me" and the requests to decide (features/delegations.md §5): what the screen
// shows of the API's two lists and what a refused decision means. Who may decide is the API's
// answer; nothing here looks at an age or a role. Pure, so it is tested without rendering.
import type { components } from "@judokisa/api-client";

export type PersonDelegations = components["schemas"]["PersonDelegations"];
export type RequestToDecide = components["schemas"]["DelegationRequestToDecide"];
type OwnRequest = PersonDelegations["requests"][number];

/** A request that the viewer may approve or reject. */
export interface Decision {
  id: string;
  version: string;
  requester: string;
  /** The child the request is about. */
  subject: string;
  /** The viewer is that child. */
  isAboutMe: boolean;
  requestedAt: string;
}

export const fullName = (name: { firstName: string; lastName: string }) =>
  `${name.firstName} ${name.lastName}`;

/**
 * The requests the viewer may decide, and the person's other pending requests. `toDecide` is the
 * viewer's own list, which also has their children's requests; give none on a child's page.
 */
export function splitRequests(
  list: PersonDelegations,
  toDecide: readonly RequestToDecide[],
): { decisions: Decision[]; waiting: OwnRequest[] } {
  const decisions: Decision[] = toDecide.map((request) => ({
    id: request.id,
    version: request.version,
    requester: fullName(request.requester),
    subject: fullName(request.subject),
    isAboutMe: request.isAboutMe,
    requestedAt: request.requestedAt,
  }));
  const listed = new Set(decisions.map((decision) => decision.id));
  const waiting: OwnRequest[] = [];
  for (const request of list.requests) {
    if (listed.has(request.id)) continue;
    if (!request.actions.includes("approve")) {
      waiting.push(request);
      continue;
    }
    decisions.push({
      id: request.id,
      version: request.version,
      requester: fullName(request.requester),
      subject: fullName(list.person),
      isAboutMe: list.isMe,
      requestedAt: request.requestedAt,
    });
  }
  return { decisions, waiting };
}

export type DecisionFailure = "expired" | "changed" | "denied" | "failed";

/** Why an approval or a rejection was not saved. All but "failed" call for the lists anew. */
export function decisionFailure(status: number, code: string | undefined): DecisionFailure {
  if (status === 409 && code === "request_expired") return "expired";
  // 404: it is gone, or the viewer's own link ended meanwhile.
  if (status === 404 || status === 409 || status === 412) return "changed";
  if (status === 403) return "denied";
  return "failed";
}
