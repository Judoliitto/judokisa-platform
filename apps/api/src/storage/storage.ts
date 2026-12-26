// File storage behind an interface (developer-experience.md §3). Nothing here has a public address:
// a file reaches someone only through an operation that authorizes them.
//
// Locally the files are in a folder (local-folder.ts). On AWS they will be in a private, versioned
// S3 bucket (architecture.md §4, operations.md §9), whose adapter comes with slice 0b.

export interface FileStorage {
  /** Stores a new file. A key is written once: a file that is there is never changed. */
  put(key: string, content: Uint8Array): Promise<void>;
  /** Null when there is no such file. */
  get(key: string): Promise<Uint8Array | null>;
  /** Does nothing when there is no such file. */
  remove(key: string): Promise<void>;
}

const SEGMENT = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/**
 * Throws unless the key is a path of names in small letters, such as "results/<id>/info.json". Made
 * of our own IDs and fixed names, never of what a client sent. Without the key in the message.
 */
export function assertStorageKey(key: string): void {
  if (key.length > 500 || !key.split("/").every((segment) => SEGMENT.test(segment))) {
    throw new TypeError("Invalid storage key");
  }
}
