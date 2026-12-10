import { z } from "zod";

// No password-length rules here: login checks the password against the
// stored hash, it doesn't judge it. The cap only bounds the hashing work.
export const createSessionSchema = z.object({
  email: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1).max(128),
  // The shopper's IP, for the per-IP login limit. Sent by the web app,
  // which calls this service server-side, so the connection's own address
  // is the web server's. Trusted because only our own apps can reach this
  // service; without it, the connection address is used.
  clientIp: z.string().trim().min(1).max(64).optional(),
});

export type CreateSessionInput = z.infer<typeof createSessionSchema>;
