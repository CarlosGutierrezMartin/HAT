/**
 * ULID generator (https://github.com/ulid/spec): 48-bit millisecond timestamp
 * plus 80 bits of randomness, Crockford base32, 26 characters. Monotonic
 * within the same millisecond, so IDs from one process sort in creation order.
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LENGTH = 10;
const RANDOM_LENGTH = 16;
const MAX_TIME = 2 ** 48 - 1;

export const ULID_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

export type RandomSource = (bytes: Uint8Array) => Uint8Array;

const defaultRandom: RandomSource = (bytes) => {
  globalThis.crypto.getRandomValues(bytes as Uint8Array<ArrayBuffer>);
  return bytes;
};

export function encodeTime(time: number): string {
  if (!Number.isInteger(time) || time < 0 || time > MAX_TIME) {
    throw new RangeError(`ULID time out of range: ${time}`);
  }
  let out = "";
  let rest = time;
  for (let i = 0; i < TIME_LENGTH; i++) {
    out = ALPHABET.charAt(rest % 32) + out;
    rest = Math.floor(rest / 32);
  }
  return out;
}

/** Decodes the millisecond timestamp of a ULID. */
export function decodeTime(id: string): number {
  if (!ULID_PATTERN.test(id)) {
    throw new TypeError(`Invalid ULID: ${id}`);
  }
  let time = 0;
  for (const char of id.slice(0, TIME_LENGTH)) {
    time = time * 32 + ALPHABET.indexOf(char);
  }
  return time;
}

function randomDigits(random: RandomSource): number[] {
  const bytes = random(new Uint8Array(RANDOM_LENGTH));
  return Array.from(bytes, (b) => b % 32);
}

/** Returns a ULID factory that is monotonic within the same millisecond. */
export function monotonicUlid(random: RandomSource = defaultRandom): (now?: number) => string {
  let lastTime = -1;
  let lastDigits: number[] = [];
  return (now = Date.now()) => {
    if (now <= lastTime) {
      // Same (or earlier) millisecond: increment the previous random part.
      const digits = [...lastDigits];
      let i = digits.length - 1;
      while (i >= 0 && digits[i] === 31) {
        digits[i] = 0;
        i--;
      }
      if (i < 0) {
        throw new RangeError("ULID random component overflow");
      }
      digits[i] = (digits[i] ?? 0) + 1;
      lastDigits = digits;
    } else {
      lastTime = now;
      lastDigits = randomDigits(random);
    }
    return encodeTime(lastTime) + lastDigits.map((d) => ALPHABET.charAt(d)).join("");
  };
}

export const ulid = monotonicUlid();

/**
 * A ULID derived from a time and a stable key: the same inputs always give
 * the same ID. Importers use it so that importing a session twice stores each
 * event once (the store ignores a second event with the same ID).
 */
export function deterministicUlid(time: number, key: string, hash: (s: string) => string): string {
  const hex = hash(key);
  let random = "";
  for (let i = 0; i < RANDOM_LENGTH; i++) {
    random += ALPHABET.charAt(Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16) % 32);
  }
  return encodeTime(Math.max(0, Math.min(MAX_TIME, Math.trunc(time)))) + random;
}
