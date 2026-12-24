// Which delivery and email adapters this process uses. Called by the start files only
// (src/main.ts and bin/job.ts), so that both store messages the same way.
import type { ApiConfig } from "../../config.ts";
import type { NotificationDelivery } from "../delivery.ts";
import type { EmailAdapter } from "../email.ts";
import { outboxDelivery } from "../outbox.ts";
import { mailpitAdapter } from "./mailpit.ts";
import { stubDelivery } from "./stub.ts";

/** The outbox where an email adapter is set. Elsewhere nothing is stored (BR-NTF-012). */
export const deliveryFor = ({ clock, email }: ApiConfig): NotificationDelivery =>
  email ? outboxDelivery({ clock, siteUrl: email.siteUrl }) : stubDelivery;

export const emailAdapterFor = (email: NonNullable<ApiConfig["email"]>): EmailAdapter =>
  mailpitAdapter(email.mailpitUrl);
