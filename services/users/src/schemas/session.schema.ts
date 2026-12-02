import { z } from "zod";

// No password-length rules here: login checks the password against the
// stored hash, it doesn't judge it. The cap only bounds the hashing work.
export const createSessionSchema = z.object({
  email: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1).max(128),
});

export type CreateSessionInput = z.infer<typeof createSessionSchema>;
