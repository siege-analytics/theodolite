/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from "vitest";
import { settleKeyed, withoutKey } from "./settled";
import { deferred } from "./testClient";

describe("settleKeyed", () => {
  it("keeps fulfilled values and per-key errors separate", async () => {
    const batch = await settleKeyed<number>([
      ["a", () => Promise.resolve(1)],
      ["b", () => Promise.reject(new Error("bad b"))],
      ["c", () => Promise.resolve(3)],
    ]);
    expect(batch.values).toEqual({ a: 1, c: 3 });
    expect(batch.errors).toEqual({ b: "Error: bad b" });
    expect(batch.firstError).toBe("Error: bad b");
  });

  it("records a synchronous throw as that key's error", async () => {
    const batch = await settleKeyed<number>([
      [
        "a",
        () => {
          throw new Error("sync");
        },
      ],
    ]);
    expect(batch.errors).toEqual({ a: "Error: sync" });
  });

  it("reports a rejection as it happens, without waiting for a pending sibling", async () => {
    const hung = deferred<number>();
    const rejected: [string, string][] = [];
    void settleKeyed<number>(
      [
        ["slow", () => hung.promise],
        ["bad", () => Promise.reject(new Error("bad"))],
      ],
      { onRejected: (key, message) => rejected.push([key, message]) },
    );
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
    }
    expect(rejected).toEqual([["bad", "Error: bad"]]);
  });

  it("stores a __proto__ key as an ordinary entry", async () => {
    const batch = await settleKeyed<number>([
      ["__proto__", () => Promise.reject(new Error("bad"))],
      ["ok", () => Promise.resolve(1)],
    ]);
    expect(Object.keys(batch.errors)).toEqual(["__proto__"]);
    expect(batch.errors["__proto__"]).toBe("Error: bad");
    expect(Object.keys(batch.values)).toEqual(["ok"]);
  });

  it("does not reject when a rejection reason cannot be converted to a string", async () => {
    const batch = await settleKeyed<number>([
      ["a", () => Promise.reject(Object.create(null))],
    ]);
    expect(batch.errors["a"]).toBe("Request failed with an unprintable error");
    expect(batch.firstError).toBe("Request failed with an unprintable error");
  });
});

describe("withoutKey", () => {
  it("drops one key and leaves the input untouched", () => {
    const input = { a: 1, b: 2 };
    expect(withoutKey(input, "a")).toEqual({ b: 2 });
    expect(input).toEqual({ a: 1, b: 2 });
  });
});
