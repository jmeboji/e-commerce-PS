import { prisma } from "../db/prisma.js";
import { HttpError } from "../middleware/error-handler.js";

// Failed logins allowed per window before further attempts are refused.
// Per email stops guessing one account's password; per IP (looser, since
// an office or mobile network can put many people behind one address)
// stops one machine working through many accounts.
export const WINDOW_MS = 15 * 60 * 1000;
export const EMAIL_LIMIT = 5;
export const IP_LIMIT = 30;

// Call before checking the password. Records the attempt, then counts it
// with the others in the window. Recording first means parallel attempts
// can't all pass a count taken before any of them was recorded.
//
// Returns the attempt's id. Over the limit, the attempt is un-recorded (so
// waiting it out isn't extended by retries) and a 429 is thrown, with
// Retry-After set to when the oldest counted attempt leaves the window.
export async function recordLoginAttempt(email: string, ip: string): Promise<string> {
  const now = Date.now();
  const since = new Date(now - WINDOW_MS);

  // Attempts older than the window never count again.
  await prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: since } } });
  const attempt = await prisma.loginAttempt.create({ data: { email, ip } });

  const [emailCount, ipCount] = await Promise.all([
    prisma.loginAttempt.count({ where: { email, createdAt: { gte: since } } }),
    prisma.loginAttempt.count({ where: { ip, createdAt: { gte: since } } }),
  ]);
  // The counts include this attempt, so the limit is reached on attempt
  // limit + 1.
  const overEmail = emailCount > EMAIL_LIMIT;
  const overIp = ipCount > IP_LIMIT;
  if (!overEmail && !overIp) {
    return attempt.id;
  }

  await prisma.loginAttempt.delete({ where: { id: attempt.id } });
  const oldest = await prisma.loginAttempt.findFirst({
    where: { ...(overEmail ? { email } : { ip }), createdAt: { gte: since } },
    orderBy: { createdAt: "asc" },
  });
  const retryAfterSeconds = Math.max(1, Math.ceil(((oldest?.createdAt.getTime() ?? now) + WINDOW_MS - now) / 1000));
  const minutes = Math.ceil(retryAfterSeconds / 60);
  throw new HttpError(
    429,
    `Too many login attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
    { "Retry-After": String(retryAfterSeconds) },
  );
}

// After a successful login: that email's failures stop counting, so a user
// who mistyped a few times starts afresh. The IP's count drops by the same
// rows.
export async function clearLoginAttempts(email: string): Promise<void> {
  await prisma.loginAttempt.deleteMany({ where: { email } });
}
