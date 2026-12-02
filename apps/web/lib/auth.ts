import { cache } from "react";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { getSessionUser, type UserResponse } from "@/lib/api/users";

// The session token lives in an httpOnly cookie, like the cart: every users
// service call is server-side, so the browser never needs to read it. The
// token is opaque; the users service decides whether it's still valid.
const SESSION_COOKIE = "session";

// The one place pages, layouts and Server Actions find out who is logged
// in. cache() makes the header and the page share a single lookup per
// request. A session the users service no longer accepts (expired, logged
// out elsewhere) reads as logged out; the stale cookie is cleared on the
// next login or logout, since cookies can't be changed while rendering.
export const getCurrentUser = cache(async (): Promise<UserResponse | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return getSessionUser(token);
});

// For deciding what to show (header links, whether the login page should
// redirect away): a users service outage reads as logged out, so those
// pages keep working, instead of throwing. Don't use it to protect data;
// there, an outage must fail closed, which getCurrentUser already does.
export async function getCurrentUserForDisplay(): Promise<UserResponse | null> {
  try {
    return await getCurrentUser();
  } catch (err) {
    // cookies() signals dynamic rendering by throwing; let Next have it.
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
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

// Server Actions only.
export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

// Where to send someone after logging in. Only same-site paths: "//evil.com"
// and "/\evil.com" are treated by browsers as other sites, so they're refused
// along with absolute URLs.
export function safeNextPath(raw: unknown): string {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return "/";
  }
  return raw;
}
