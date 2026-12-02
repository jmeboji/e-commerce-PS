import { z } from "zod";

// Trimmed and lowercased before validating, so "A@x.com " and "a@x.com" are
// the same account under the unique index.
const email = z.string().trim().toLowerCase().email();

// 8 is NIST's minimum; the cap stops someone making the server hash
// megabytes of input. No composition rules (NIST advises against them).
export const passwordSchema = z.string().min(8).max(128);

export const createUserSchema = z.object({
  email,
  name: z.string().trim().min(1),
  password: passwordSchema,
});

// Password changes aren't supported here; they'll need the current password,
// which is ECOM-24's territory.
export const updateUserSchema = z
  .object({
    email,
    name: z.string().trim().min(1),
  })
  .partial();

export const userIdParamSchema = z.object({
  id: z.string().uuid(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
