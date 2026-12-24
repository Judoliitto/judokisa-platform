// The port for sending one finished email: Mailpit locally, SES later (#212). Only the sender
// (sender.ts) calls it.
import type { LogCode } from "@judokisa/log";

export interface Email {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export interface EmailAdapter {
  /**
   * Sends one email and returns the service's ID for it, if it gives one. Throws `EmailError`
   * when the service can't be reached or refuses. Stops when `signal` aborts.
   */
  readonly send: (email: Email, signal: AbortSignal) => Promise<string | null>;
}

/**
 * Why an email was not sent, as codes only. The service's own text can repeat the address, so it
 * is never kept here or in `cause` (notifications.md section 9, hard rule 2).
 */
export class EmailError extends Error {
  override name = "EmailError";
  readonly reason: LogCode;
  readonly httpStatus: number | undefined;
  constructor(reason: LogCode, httpStatus?: number) {
    super(reason);
    this.reason = reason;
    this.httpStatus = httpStatus;
  }
}
