import { z } from "zod";

import { Role } from "@/core/db/generated/enums";
import { registerSchema } from "@/modules/auth";

export const accountIdSchema = z.string().cuid();
export const createAdministratorSchema = registerSchema.extend({
  role: z.enum(["ANALYST", "EDITOR_ADMIN", "ADMIN"]),
});
export const roleChangeSchema = z.object({ userId: accountIdSchema, role: z.enum(Role) });
export const activeChangeSchema = z.object({
  userId: accountIdSchema,
  active: z.enum(["true", "false"]).transform((value) => value === "true"),
});
