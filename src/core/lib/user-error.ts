/**
 * Errors with a message that is safe to show the user.
 *
 * The service layer throws these for *expected* conditions ("unpublish this
 * post before deleting it", "reply depth is one level"). Everything else — a
 * Prisma engine error, a connection failure — must reach the caller as a
 * generic failure: engine internals and constraint names never belong in a
 * form error message.
 */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}
