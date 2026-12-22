// The catalog: one definition for every event. A new notification adds an event (events.ts)
// and its definition here; the service does not change.
import type { NotificationDefinition } from "./definition.ts";
import type { EventOf, NotificationId } from "./events.ts";
import { competitionCancelled, type CancellationFacts } from "./ntf-cmp-001.ts";

export interface Facts {
  "NTF-CMP-001": CancellationFacts;
}

export const catalog: {
  readonly [Id in NotificationId]: NotificationDefinition<EventOf<Id>, Facts[Id]>;
} = {
  "NTF-CMP-001": competitionCancelled,
};
