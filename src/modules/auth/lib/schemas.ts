import { z } from "zod";

/**
 * Zod input contracts for the auth flows. These are the single source of truth:
 * the server actions re-parse with them and the client forms reuse them for
 * inline validation, so the two can never disagree.
 */

export const registerSchema = z
  .object({
    firstName: z.string().trim().min(1, "First name is required").max(50),
    lastName: z.string().trim().min(1, "Last name is required").max(50),
    // Trim BEFORE the format check — zod validates the email pattern before it
    // runs transforms, so a trailing space would otherwise be reported as an
    // invalid address instead of being normalized away.
    email: z
      .string()
      .trim()
      .pipe(z.email("Enter a valid email address").max(254))
      .transform((value) => value.toLowerCase()),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(72) // argon2 input limit
      .regex(/[a-z]/, "Include at least one lowercase letter")
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .pipe(z.email("Enter a valid email address").max(254))
      .transform((v) => v.toLowerCase()),
    password: z.string().min(1, "Password is required").max(72),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
