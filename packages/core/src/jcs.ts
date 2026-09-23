/**
 * JSON Canonicalization Scheme (RFC 8785).
 *
 * Primitives are serialized as ECMAScript's `JSON.stringify` does, object
 * properties are sorted by UTF-16 code units (JavaScript's default string
 * order), and array order is preserved. Properties whose value is `undefined`
 * are omitted, like `JSON.stringify`.
 */
export class CanonicalizationError extends Error {
  override readonly name = "CanonicalizationError";
}

export function canonicalize(value: unknown): string {
  return serialize(value, "$");
}

function serialize(value: unknown, path: string): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new CanonicalizationError(`Non-finite number at ${path}`);
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item, i) => serialize(item, `${path}[${i}]`)).join(",")}]`;
  }
  if (typeof value === "object" && isPlainObject(value)) {
    const entries = Object.keys(value)
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .sort()
      .map((key) => {
        const child = (value as Record<string, unknown>)[key];
        return `${JSON.stringify(key)}:${serialize(child, `${path}.${key}`)}`;
      });
    return `{${entries.join(",")}}`;
  }
  throw new CanonicalizationError(`Unsupported ${typeof value} at ${path}`);
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
