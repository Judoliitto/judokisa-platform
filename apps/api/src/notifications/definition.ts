// What one notification consists of: who gets it, what its text needs, and the texts.
import type { Tx } from "@judokisa/db";
import type { Language, RecipientRef, RecordRefs } from "./message.ts";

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
  /** Runs in the write transaction. `today` is the Finnish date, for age rules. */
  readonly recipients: (tx: Tx, event: Event, today: string) => Promise<readonly Found[]>;
  /** Loads what the texts need from a message's records. */
  readonly facts: (tx: Tx, records: RecordRefs) => Promise<Facts>;
  readonly templates: Readonly<Record<Language, (facts: Facts) => Text>>;
}
