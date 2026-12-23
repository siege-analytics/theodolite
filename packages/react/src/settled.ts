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

/**
 * Run keyed requests together and keep each outcome separate, so one
 * rejected response (e.g. a response the client's validators refuse) cannot
 * discard its valid siblings the way `Promise.all` would. Never rejects: a
 * request that throws synchronously is recorded as that key's error.
 */
export async function settleKeyed<T>(
  requests: readonly (readonly [key: string, request: () => Promise<T>])[],
): Promise<SettledBatch<T>> {
  const outcomes = await Promise.all(
    requests.map(async ([key, request]) => {
      try {
        return { key, ok: true as const, value: await request() };
      } catch (caught: unknown) {
        return { key, ok: false as const, reason: caught };
      }
    }),
  );
  const values: Record<string, T> = {};
  const errors: Record<string, string> = {};
  let firstError: string | undefined;
  for (const outcome of outcomes) {
    if (outcome.ok) {
      values[outcome.key] = outcome.value;
    } else {
      const message = String(outcome.reason);
      errors[outcome.key] = message;
      firstError ??= message;
    }
  }
  return { values, errors, firstError };
}
