/**
 * Storage-driver errors. Deliberately small: the upload/egress routes map
 * these to generic 4xx/5xx responses and never forward `message` to clients.
 */

export class StorageError extends Error {}

/** The object does not exist at the given key. */
export class NotFoundError extends StorageError {}

/** `put()` without `replace` on an existing key. */
export class StorageAlreadyExistsError extends StorageError {}

/** Bytes written ≠ bytes the caller declared (or checksum mismatch). */
export class IntegrityError extends StorageError {}
