// Where no email adapter is set, messages are neither stored nor sent (BR-NTF-012): everywhere
// but locally until #212.
import type { NotificationDelivery } from "../delivery.ts";

export const stubDelivery: NotificationDelivery = {
  enqueue: () => Promise.resolve(),
};
