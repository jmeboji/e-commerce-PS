import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { getSessionUser, type UserResponse } from "@/lib/api/users";

// Its own cookie name, separate from the shop's "session": being logged in
// to the shop never logs anyone in here, even on a host the two share.
const SESSION_COOKIE = "admin_session";

// The admin logged in on this browser, or null: no cookie, a session the
// users service no longer accepts, or an account that isn't (or is no
// longer) an admin. The role is checked on every request, so revoking it
// takes effect at once. cache(): one lookup per request.
export const getCurrentAdmin = cache(async (): Promise<UserResponse | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const user = await getSessionUser(token);
  return user?.role === "ADMIN" ? user : null;
});

// Call at the top of every admin page and every admin Server Action:
// sends anyone who isn't an admin to the login page. Fails closed: if the
// users service can't be reached, this throws to the error page instead
// of letting anyone through.
export async function requireAdmin(): Promise<UserResponse> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  return admin;
}

// For the header only: an outage reads as logged out rather than taking
// down the layout. Never use it to decide access.
export async function getCurrentAdminForDisplay(): Promise<UserResponse | null> {
  try {
    return await getCurrentAdmin();
  } catch (err) {
    unstable_rethrow(err);
    console.error("Couldn't check who is logged in:", err);
    return null;
  }
}

export async function getSessionToken(): Promise<string | null> {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

// Server Actions only.
export async function setSessionCookie(token: string, expiresAt: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    // Strict: the admin app is never reached by following a link from
    // another site, so its cookie never needs to travel with one.
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

// Server Actions only.
export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

// The browser's IP for the users service's per-IP login limit; see
// apps/web/app/account/actions.ts for why it's the last entry.
export async function clientIp(): Promise<string | undefined> {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",").at(-1)?.trim() || undefined;
}
