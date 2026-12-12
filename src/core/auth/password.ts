import { hash, verify } from "@node-rs/argon2";

/**
 * Password hashing — argon2id per OWASP baseline.
 * (`@node-rs/argon2` ships prebuilt binaries, so no native build pain on Windows.)
 */

const MEMORY_COST_KIB = 19_456; // 19 MiB
const TIME_COST = 2;
const PARALLELISM = 1;

export function hashPassword(password: string): Promise<string> {
  return hash(password, {
    memoryCost: MEMORY_COST_KIB,
    timeCost: TIME_COST,
    parallelism: PARALLELISM,
    algorithm: 2 /* Argon2id — @node-rs/argon2 exposes it as the numeric enum */,
  });
}

export function verifyPassword(hashed: string, password: string): Promise<boolean> {
  return verify(hashed, password);
}
