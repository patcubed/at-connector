/**
 * protobufjs decodes an unset field as its default (0 for delay, Long 0 for time), so a
 * missing delay would read as "on time". Read fields only when the feed actually sent them.
 */
export function sent<T extends object, K extends keyof T>(
  obj: T | null | undefined,
  key: K,
): T[K] | undefined {
  return obj && Object.hasOwn(obj, key) ? obj[key] : undefined;
}

/** int64 fields decode as Long objects; Number() converts them. */
export function sentNumber<T extends object>(
  obj: T | null | undefined,
  key: keyof T,
): number | undefined {
  const value = sent(obj, key);
  return value === undefined || value === null ? undefined : Number(value);
}
