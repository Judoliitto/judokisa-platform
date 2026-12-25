// What one notification consists of: who gets it, what its text needs, and the texts.
import type { Tx } from "@judokisa/db";
import type { Language, RecipientRef, RecordRefs } from "./message.ts";

/** What the function that makes a secret link is told about the message. */
export interface LinkRequest<Event> {
  readonly event: Event;
  readonly recipient: RecipientRef;
  readonly records: RecordRefs;
  /** The link starts with this, e.g. "http://localhost:5173". */
  readonly siteUrl: string;
  /** The time of sending: the validity starts here. */
  readonly now: Date;
}

/** One reason to tell a recipient. The same recipient may be found more than once. */
export interface Found {
  readonly recipient: RecipientRef;
  readonly records: RecordRefs;
  /** The recipient's language, when known. Finnish otherwise (BR-NTF-004). */
  readonly language?: Language;
}

export interface Text {
  readonly subject: string;
  readonly text: string;
}

export interface NotificationDefinition<Event, Facts> {
  /**
   * Runs in the write transaction, and again when each message is sent (BR-NTF-009): it must give
   * the same answer then, unless somebody's rights have changed. `today` is the Finnish date of
   * `now`, for age rules.
   */
  readonly recipients: (
    tx: Tx,
    event: Event,
    today: string,
    now: Date,
  ) => Promise<readonly Found[]>;
  /**
   * Whether the entries' own participants and contacts are told as such. They then keep their
   * message whatever has changed before it is sent (BR-NTF-009).
   */
  readonly tellsEntrySide: boolean;
  /**
   * Makes the message's secret link (BR-NTF-010), in the transaction that claims the message just
   * before it is sent. Saves the hash of a new token and its expiry, and returns the link, which
   * goes only into the text. Runs again with a new token if sending is retried.
   */
  readonly secretLink?: (tx: Tx, request: LinkRequest<Event>) => Promise<string>;
  /** Loads what the texts need from a message's records, and from the event what has changed since. */
  readonly facts: (tx: Tx, records: RecordRefs, event: Event) => Promise<Facts>;
  /** `link` is given when the definition has a `secretLink`. */
  readonly templates: Readonly<Record<Language, (facts: Facts, link?: string) => Text>>;
}
