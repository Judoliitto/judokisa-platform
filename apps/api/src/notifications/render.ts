// A message's subject and text, from its records as they are when rendered.
import type { Tx } from "@judokisa/db";
import { catalog, type Facts } from "./catalog.ts";
import type { NotificationDefinition, Text } from "./definition.ts";
import type { EventOf, NotificationId } from "./events.ts";
import type { NotificationMessage } from "./message.ts";

export async function renderMessage<Id extends NotificationId>(
  tx: Tx,
  message: NotificationMessage<Id>,
): Promise<Text> {
  const definition: NotificationDefinition<EventOf<Id>, Facts[Id]> = catalog[
    message.notificationId
  ];
  return definition.templates[message.language](await definition.facts(tx, message.records));
}
