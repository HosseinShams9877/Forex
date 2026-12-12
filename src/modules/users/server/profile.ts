import { AuthorizationError, getSession, hashPassword, verifyPassword } from "@/core/auth";
import { prisma } from "@/core/db";
import { generateToken } from "@/core/lib/crypto";
import { UserFacingError } from "@/core/lib/user-error";
import { buildKey, getStorage, tmpKey, verifyAvatarUpload } from "@/modules/storage";

async function requireProfileSession() {
  const session = await getSession();
  if (!session) throw new AuthorizationError("Sign in to manage your profile.");
  return session;
}

export async function saveProfileName(firstName: string, lastName: string) {
  const { user } = await requireProfileSession();
  await prisma.user.update({ where: { id: user.id, isActive: true }, data: { firstName, lastName } });
}

const avatarExtensions = new Map([["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"]]);

async function deleteImage(key: string) {
  try { await (await getStorage()).delete(key); }
  catch { console.error("[profile] Could not remove an unused image."); }
}

async function deletePreviousAvatar(userId: string, avatar: string | null) {
  const key = avatar?.replace(/^\/api\/files\//, "");
  if (key?.startsWith(`avatars/${userId}/`)) await deleteImage(key);
}

export async function saveProfileAvatar(uploadId: string, proof: string) {
  const { user } = await requireProfileSession();
  if (!await verifyAvatarUpload(user.id, uploadId, proof)) throw new UserFacingError("This upload is unavailable.");
  const temporary = tmpKey(uploadId);
  const storage = await getStorage();
  const meta = await storage.metadata(temporary);
  const ext = meta && avatarExtensions.get(meta.mimeType);
  if (!meta || !ext) throw new UserFacingError("Upload a PNG, JPEG or WebP image first.");
  const key = buildKey("avatar", { userId: user.id, fileId: generateToken(), ext });
  const { stream } = await storage.get(temporary);
  await storage.put(key, stream, meta);
  try {
    const saved = await prisma.user.updateMany({
      where: { id: user.id, isActive: true, avatarUrl: user.avatarUrl },
      data: { avatarUrl: key },
    });
    if (!saved.count) throw new UserFacingError("Your profile changed. Refresh and try again.");
  } catch (error) {
    await deleteImage(key);
    throw error;
  }
  await deleteImage(temporary);
  await deletePreviousAvatar(user.id, user.avatarUrl);
}

export async function removeProfileAvatar() {
  const { user } = await requireProfileSession();
  const saved = await prisma.user.updateMany({
    where: { id: user.id, isActive: true, avatarUrl: user.avatarUrl },
    data: { avatarUrl: null },
  });
  if (saved.count) await deletePreviousAvatar(user.id, user.avatarUrl);
}

export async function changeProfilePassword(currentPassword: string, newPassword: string) {
  const { user, session } = await requireProfileSession();
  const account = await prisma.user.findUnique({
    where: { id: user.id, isActive: true }, select: { passwordHash: true },
  });
  if (!account || !await verifyPassword(account.passwordHash, currentPassword)) {
    throw new UserFacingError("Current password is incorrect.");
  }
  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    const changed = await tx.user.updateMany({
      where: { id: user.id, isActive: true, passwordHash: account.passwordHash,
        sessions: { some: { id: session.id, expiresAt: { gt: new Date() } } } },
      data: { passwordHash },
    });
    if (!changed.count) throw new UserFacingError("Your credentials changed. Sign in and try again.");
    await tx.session.deleteMany({ where: { userId: user.id, id: { not: session.id } } });
  });
}

export async function signOutOtherDevices() {
  const { user, session } = await requireProfileSession();
  await prisma.session.deleteMany({ where: { userId: user.id, id: { not: session.id } } });
}
