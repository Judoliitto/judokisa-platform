// The delivery port. Only the notification service calls it (BR-NTF-002). It knows nothing of
// channels, so email and web push can both sit behind it. The outbox and the adapters that send
// are #212.
import type { Tx } from "@judokisa/db";
import type { NotificationMessage } from "./message.ts";

export interface NotificationDelivery {
  /**
   * Stores the messages for sending, in the caller's transaction (backend-conventions.md §7):
   * a rolled-back change leaves nothing to send. Resolves addresses there too: contacts may
   * change later (BR-NTF-003). Must not send or call anything external.
   */
  readonly enqueue: (tx: Tx, messages: readonly NotificationMessage[]) => Promise<void>;
}
