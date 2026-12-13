// Hermes has no Web Crypto. Give nonce.ts a secure getRandomValues before anything uses it.
import * as ExpoCrypto from "expo-crypto";

const g = globalThis as { crypto?: { getRandomValues?: unknown } };
if (!g.crypto) g.crypto = {};
if (typeof g.crypto.getRandomValues !== "function") {
  g.crypto.getRandomValues = ExpoCrypto.getRandomValues;
}
