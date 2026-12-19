// Time-ordered IDs: UUID version 7 (RFC 9562), as ADR-0003 decides. The first 48 bits are the
// Unix time in milliseconds from the injected clock, so IDs sort by creation time. Within one
// millisecond a 12-bit counter keeps them increasing (RFC 9562 §6.2, method 1); if the clock
// moves backwards (a test clock set back), the last timestamp is kept so IDs still increase.
import { getRandomValues } from "node:crypto";
import { systemClock, type Clock } from "./clock.ts";

export type RandomBytes = (bytes: Uint8Array) => Uint8Array;

const defaultRandom: RandomBytes = (bytes) => getRandomValues(bytes);

export function uuidv7Generator(
  clock: Clock = systemClock,
  random: RandomBytes = defaultRandom,
): () => string {
  let lastMs = -1;
  let counter = 0;
  return () => {
    let ms = Math.max(clock.now().getTime(), lastMs);
    const bytes = random(new Uint8Array(16));
    if (ms === lastMs) {
      counter += 1;
      if (counter > 0xfff) {
        ms += 1;
        counter = 0;
      }
    } else {
      // A fresh random start below 0x800 leaves room to count up within the millisecond.
      counter = (((bytes[6] ?? 0) << 8) | (bytes[7] ?? 0)) & 0x7ff;
    }
    lastMs = ms;
    if (ms < 0 || ms > 0xffff_ffff_ffff) throw new RangeError("Clock time is outside UUIDv7");

    bytes[0] = Math.floor(ms / 2 ** 40) & 0xff;
    bytes[1] = Math.floor(ms / 2 ** 32) & 0xff;
    bytes[2] = (ms >>> 24) & 0xff;
    bytes[3] = (ms >>> 16) & 0xff;
    bytes[4] = (ms >>> 8) & 0xff;
    bytes[5] = ms & 0xff;
    bytes[6] = 0x70 | (counter >>> 8);
    bytes[7] = counter & 0xff;
    bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f);

    const hex = Buffer.from(bytes).toString("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
}

const uuidv7Pattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isUuidV7(value: string): boolean {
  return uuidv7Pattern.test(value);
}

/** The creation time encoded in a UUIDv7. */
export function uuidv7Time(id: string): Date {
  if (!isUuidV7(id)) throw new TypeError("Not a UUIDv7");
  return new Date(Number.parseInt(id.slice(0, 8) + id.slice(9, 13), 16));
}
