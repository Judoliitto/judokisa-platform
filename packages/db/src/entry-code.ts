// The entry ID as it is written in JudoShiai's ID column (features/registration-organizers.md
// BR-REG-114). JudoShiai's competitor dialog cuts an ID to 30 characters and a UUID has 36, so the
// 128-bit value is written in Crockford base32: 26 symbols, big-endian, zeros on the left, upper
// case. The export writes it and the results import reads it back.

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 26;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 26 symbols hold 130 bits, so the first one is at most 7. */
const CODE = new RegExp(`^[0-7][${ALPHABET}]{${String(LENGTH - 1)}}$`, "i");

export function encodeEntryId(uuid: string): string {
  if (!UUID.test(uuid)) throw new TypeError("Not a UUID");
  let value = BigInt(`0x${uuid.replaceAll("-", "")}`);
  let code = "";
  for (let symbol = 0; symbol < LENGTH; symbol++) {
    code = ALPHABET.charAt(Number(value & 31n)) + code;
    value >>= 5n;
  }
  return code;
}

/**
 * The entry ID of a received value, as a lower-case UUID: from its 26-symbol code or from a plain
 * UUID. Null for anything else, such as a code that was cut: there is no prefix matching.
 */
export function decodeEntryId(received: string): string | null {
  if (UUID.test(received)) return received.toLowerCase();
  if (!CODE.test(received)) return null;
  let value = 0n;
  for (const symbol of received.toUpperCase())
    value = (value << 5n) | BigInt(ALPHABET.indexOf(symbol));
  const hex = value.toString(16).padStart(32, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
