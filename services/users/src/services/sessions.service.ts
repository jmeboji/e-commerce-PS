import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../db/prisma.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { clearLoginAttempts, recordLoginAttempt } from "./login-attempts.service.js";
import { HttpError } from "../middleware/error-handler.js";
import type { CreateSessionInput } from "../schemas/session.schema.js";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// Same message for an unknown email and a wrong password, so login can't be
// used to find out which emails have accounts.
const INVALID_CREDENTIALS = "Invalid email or password";

// Verified against when the email is unknown, so that path costs one scrypt
// like a real check and response timing doesn't reveal whether the account
// exists. Created once, lazily.
let dummyHash: Promise<string> | undefined;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession({ email, password }: CreateSessionInput, ip: string) {
  // Before any password work: a refused attempt costs no scrypt.
  await recordLoginAttempt(email, ip);

  const user = await prisma.user.findUnique({
    where: { email },
    omit: { passwordHash: false },
  });
  const ok = user
    ? await verifyPassword(password, user.passwordHash)
    : await verifyPassword(password, await (dummyHash ??= hashPassword("timing-equaliser")));
  if (!user || !ok) {
    throw new HttpError(401, INVALID_CREDENTIALS);
  }
  await clearLoginAttempts(email);

  const token = randomBytes(32).toString("base64url");
  const session = await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  // passwordHash was only fetched for the check above; don't return it.
  const { passwordHash: _passwordHash, ...publicUser } = user;
  return { token, expiresAt: session.expiresAt, user: publicUser };
}

// The user for a token, or a 401 if the token is unknown or expired. An
// expired session is deleted on sight.
export async function getSessionUser(token: string) {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) {
    throw new HttpError(401, "Not logged in");
  }
  if (session.expiresAt <= new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    throw new HttpError(401, "Not logged in");
  }
  return session.user;
}

// Idempotent: logging out with an unknown or already-deleted token succeeds.
export async function deleteSession(token: string) {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}
