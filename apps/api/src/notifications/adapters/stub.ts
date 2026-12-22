// The only delivery adapter until the outbox (#212): sends and stores nothing.
import type { NotificationDelivery } from "../delivery.ts";

export const stubDelivery: NotificationDelivery = {
  enqueue: () => Promise.resolve(),
};
