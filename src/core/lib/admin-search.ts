import { z } from "zod";

export type AdminSearchParams = Record<string, string | string[] | undefined>;

export const adminPageSchema = z.string().regex(/^\d+$/).transform(Number)
  .pipe(z.number().int().min(1).max(100_000)).catch(1);

export const adminSearchSchema = z.string().trim().max(150).catch("");

export const ADMIN_PAGE_SIZE = 25;
