import { z } from "zod";
import { registerSchema } from "@/modules/auth";

export const profileNameSchema = registerSchema.pick({ firstName: true, lastName: true });
export const avatarUploadSchema = z.object({
  uploadId: z.string().regex(/^[a-z0-9]{64}$/),
  proof: z.string().regex(/^[a-f0-9]{64}$/),
});
export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: registerSchema.shape.password,
  confirmPassword: z.string().max(72),
}).refine((input) => input.newPassword === input.confirmPassword, { message: "New passwords must match.", path: ["confirmPassword"] })
  .refine((input) => input.newPassword !== input.currentPassword, { message: "Choose a different password.", path: ["newPassword"] });
