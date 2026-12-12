import { env } from "@/core/config/env";

import { LocalStorage } from "./local";
import type { FileStorage } from "./types";

/**
 * Driver factory. The app only ever calls `getStorage()`; which driver answers
 * is decided by env, so deployments swap local disk for a bucket without a
 * code change.
 *
 * Load the S3 driver only when the application selects it.
 */

let driverPromise: Promise<FileStorage> | null = null;

/** The configured storage driver (created once per process). */
export function getStorage(): Promise<FileStorage> {
  if (!driverPromise) {
    driverPromise =
      env.STORAGE_DRIVER === "s3"
        ? import("./s3").then(({ S3Storage }) => new S3Storage())
        : Promise.resolve(new LocalStorage(env.STORAGE_LOCAL_DIR));
  }
  return driverPromise;
}

/**
 * Test/script entry point: a local driver rooted anywhere. The dev `./storage`
 * tree must never accumulate verification artifacts.
 */
export function createLocalStorage(root: string): FileStorage {
  return new LocalStorage(root);
}
