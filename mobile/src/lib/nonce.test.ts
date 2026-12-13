import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { randomNonce, sha256Hex, uuid } from "./nonce";

describe("sha256Hex", () => {
  test("known vectors", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  test("matches node for many lengths and non-ASCII", () => {
    for (const s of ["a".repeat(55), "a".repeat(56), "a".repeat(64), "b".repeat(1000), "café 🙂 ✏️"]) {
      expect(sha256Hex(s)).toBe(createHash("sha256").update(s, "utf8").digest("hex"));
    }
  });
});

describe("ids", () => {
  test("uuid is v4 shaped and unique", () => {
    const a = uuid();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(Array.from({ length: 200 }, uuid)).size).toBe(200);
  });
  test("nonce is url-safe with the requested length", () => {
    const n = randomNonce(40);
    expect(n).toHaveLength(40);
    expect(n).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});
