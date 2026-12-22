// A message's subject and text, from its records as they are when rendered.
import type { Tx } from "@judokisa/db";
import { catalog } from "./catalog.ts";
import type { Text } from "./definition.ts";
import type { NotificationId } from "./events.ts";
import type { NotificationMessage } from "./message.ts";

export async function renderMessage(
  tx: Tx,
  message: NotificationMessage<NotificationId>,
): Promise<Text> {
  const definition = catalog[message.notificationId];
  return definition.templates[message.language](await definition.facts(tx, message.records));
}
