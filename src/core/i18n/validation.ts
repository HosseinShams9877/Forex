import { z } from "zod";

export const optionalPersian = (max: number) =>
  z.string().trim().max(max).transform((value) => value || null).optional();
