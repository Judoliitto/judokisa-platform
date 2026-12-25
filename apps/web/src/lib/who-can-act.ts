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

export type Kind = "guardians" | "coaches" | "representatives" | "blocked" | "pending";

/**
 * The kinds of access that there are none of, in the sections' order. Trusted helpers are never
 * named: only an adult has them, and naming them would judge the age.
 */
export function emptyKinds(list: PersonDelegations, toDecide: readonly RequestToDecide[]): Kind[] {
  const { decisions, waiting } = splitRequests(list, toDecide);
  const none: Record<Kind, boolean> = {
    guardians: !list.delegates.some((delegate) => delegate.type === "guardian"),
    coaches: !list.delegates.some((delegate) => delegate.type === "coach"),
    // A club without representatives is still listed, so it counts.
    representatives: list.clubs.length === 0,
    blocked: list.blockedClubs.length === 0,
    // A request to decide is pending too, so "no pending requests" would contradict it.
    pending: decisions.length === 0 && waiting.length === 0 && list.claimInvitation === null,
  };
  return (Object.keys(none) as Kind[]).filter((kind) => none[kind]);
}

/** The messages under "whoCanAct.nothing", as a translator of that namespace takes them. */
export type NothingText = (
  key: "own" | "other" | "join" | "joinLast" | `kinds.${Kind}`,
  values?: Record<string, string>,
) => string;

/** One sentence naming the empty kinds, or null when there are none. */
export function nothingSentence(
  t: NothingText,
  kinds: readonly Kind[],
  isMe: boolean,
): string | null {
  const [first, ...rest] = kinds.map((kind) => t(`kinds.${kind}`));
  if (first === undefined) return null;
  const listed = rest.reduce(
    (all, kind, at) => t(at === rest.length - 1 ? "joinLast" : "join", { kinds: all, kind }),
    first,
  );
  return t(isMe ? "own" : "other", { kinds: listed });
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
