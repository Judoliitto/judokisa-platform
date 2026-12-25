// A message's subject and text, from its records as they are when rendered.
import type { Tx } from "@judokisa/db";
import { catalog, type Catalog, type Facts } from "./catalog.ts";
import type { NotificationDefinition, Text } from "./definition.ts";
import type { EventOf, NotificationId } from "./events.ts";
import type { NotificationMessage } from "./message.ts";

export async function renderMessage<Id extends NotificationId>(
  tx: Tx,
  event: EventOf<Id>,
  message: NotificationMessage<Id>,
  { link, definitions = catalog }: { link?: string | undefined; definitions?: Catalog } = {},
): Promise<Text> {
  const definition: NotificationDefinition<EventOf<Id>, Facts[Id]> = definitions[
    message.notificationId
  ];
  const facts = await definition.facts(tx, message.records, event);
  return definition.templates[message.language](facts, link);
}
