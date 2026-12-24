/* SPDX-License-Identifier: Apache-2.0 */

/**
 * The outcome of a batch of independent keyed requests: the values that
 * resolved and, separately, an error message for each key that rejected.
 */
export interface SettledBatch<T> {
  readonly values: Readonly<Record<string, T>>;
  readonly errors: Readonly<Record<string, string>>;
  /** The first rejection's message (in request order), if any rejected. */
  readonly firstError: string | undefined;
}

const UNPRINTABLE_ERROR = "Request failed with an unprintable error";

/** `String(reason)`, but never throws (e.g. for a null-prototype object). */
function errorMessage(reason: unknown): string {
  try {
    return String(reason);
  } catch {
    return UNPRINTABLE_ERROR;
  }
}

/**
 * A record with no prototype, so an id such as `__proto__` is stored and
 * enumerated as an ordinary key instead of hitting `Object.prototype`.
 */
function keyedRecord<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

/** A copy of `record` without `key` (null-prototype, like the batch maps). */
export function withoutKey<T>(
  record: Readonly<Record<string, T>>,
  key: string,
): Record<string, T> {
  const out = keyedRecord<T>();
  for (const [k, v] of Object.entries(record)) {
    if (k !== key) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Run keyed requests together and keep each outcome separate, so one
 * rejected response (e.g. a response the client's validators refuse) cannot
 * discard its valid siblings the way `Promise.all` would. Never rejects: a
 * request that throws synchronously is recorded as that key's error.
 *
 * `onRejected` fires as each rejection happens, so a caller can surface it
 * without waiting for a slow or hung sibling; the resolved batch remains the
 * authoritative result once every request has settled.
 */
export async function settleKeyed<T>(
  requests: readonly (readonly [key: string, request: () => Promise<T>])[],
  options?: {
    readonly onRejected?: (key: string, message: string) => void;
  },
): Promise<SettledBatch<T>> {
  const outcomes = await Promise.all(
    requests.map(async ([key, request]) => {
      try {
        return { key, ok: true as const, value: await request() };
      } catch (caught: unknown) {
        const message = errorMessage(caught);
        options?.onRejected?.(key, message);
        return { key, ok: false as const, message };
      }
    }),
  );
  const values = keyedRecord<T>();
  const errors = keyedRecord<string>();
  let firstError: string | undefined;
  for (const outcome of outcomes) {
    if (outcome.ok) {
      values[outcome.key] = outcome.value;
    } else {
      errors[outcome.key] = outcome.message;
      firstError ??= outcome.message;
    }
  }
  return { values, errors, firstError };
}
