import { hmacHex, verifyHmacHex } from "@/core/lib/crypto";

function avatarClaim(userId: string, uploadId: string) {
  return `avatar-upload:${userId}:${uploadId}`;
}

export function signAvatarUpload(userId: string, uploadId: string) {
  return hmacHex(avatarClaim(userId, uploadId));
}

export function verifyAvatarUpload(userId: string, uploadId: string, proof: string) {
  return verifyHmacHex(avatarClaim(userId, uploadId), proof);
}

export function signCourseUpload(userId: string, uploadId: string) {
  return hmacHex(`course-upload:${userId}:${uploadId}`);
}

export function verifyCourseUpload(userId: string, uploadId: string, proof: string) {
  return verifyHmacHex(`course-upload:${userId}:${uploadId}`, proof);
}
