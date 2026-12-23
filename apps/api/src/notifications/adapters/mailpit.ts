// Sends emails to Mailpit, the inbox of the local stack, over its HTTP API (ADR-0012 §1). Works
// only locally: config.ts refuses its setting elsewhere (BR-NTF-012, BR-DEV-005).
import { code } from "@judokisa/log";
import { EmailError, type EmailAdapter } from "../email.ts";

const from = { Name: "Judokisa", Email: "judokisa@example.com" };

export function mailpitAdapter(mailpitUrl: string): EmailAdapter {
  const address = new URL("/api/v1/send", mailpitUrl);
  return {
    async send({ to, subject, text }, signal) {
      let response: Response;
      try {
        response = await fetch(address, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ From: from, To: [{ Email: to }], Subject: subject, Text: text }),
          signal,
        });
      } catch {
        throw new EmailError(code("mailpit_unreachable"));
      }
      if (!response.ok) {
        // The answer can repeat the address: it is not read.
        await response.body?.cancel().catch(() => undefined);
        throw new EmailError(code("mailpit_refused"), response.status);
      }
      // The email is accepted, so a strange answer must not make it a failure and send it again.
      const answer = (await response.json().catch(() => null)) as { ID?: unknown } | null;
      return typeof answer?.ID === "string" ? answer.ID : null;
    },
  };
}
