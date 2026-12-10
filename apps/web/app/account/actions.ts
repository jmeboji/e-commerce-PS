"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, createUser, deleteSession, type SessionResponse } from "@/lib/api/users";
import { clearSessionCookie, getSessionToken, safeNextPath, setSessionCookie } from "@/lib/auth";
import { adoptGuestCart, forgetCart } from "@/lib/cart-session";

// The shopper's IP, for the users service's per-IP login limit. The last
// X-Forwarded-For entry is the one added by the proxy nearest this server
// (or by Next itself from the socket when there's no proxy), so earlier,
// client-supplied entries are ignored. Without a proxy that sets the header
// in production, a client can still send its own value; the per-email
// limit doesn't depend on this.
async function clientIp(): Promise<string | undefined> {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",").at(-1)?.trim() || undefined;
}

// Logs in this browser: session cookie, then the guest's cart joins the
// account's. A failed merge doesn't block the login; the guest's items stay
// in their guest cart, which the account just doesn't show.
async function startSession(session: SessionResponse): Promise<void> {
  await setSessionCookie(session.token, session.expiresAt);
  try {
    await adoptGuestCart(session.user.id);
  } catch (err) {
    console.error(`Couldn't move the guest cart into account ${session.user.id}:`, err);
  }
}

// Field values come back on an error so the form can keep them. Never the
// password: it isn't sent back to the browser.
export type AuthFormState = { message: string; name?: string; email?: string };

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function signUp(_prevState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const name = field(formData, "name").trim();
  const email = field(formData, "email").trim();
  const password = field(formData, "password");
  const next = safeNextPath(formData.get("next"));
  const keep = { name, email };

  // The users service validates too; checking here gives specific messages
  // instead of a generic "invalid".
  if (!name) return { ...keep, message: "Enter your name." };
  if (!email.includes("@")) return { ...keep, message: "Enter a valid email address." };
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    return { ...keep, message: `Use a password of ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.` };
  }

  let session;
  try {
    const created = await createUser({ name, email, password });
    if (!created.ok) {
      return {
        ...keep,
        message:
          created.reason === "email-taken"
            ? "An account with this email already exists. Log in instead."
            : "Check your details and try again.",
      };
    }
    session = await createSession(email, password, await clientIp());
  } catch (err) {
    console.error("signUp failed:", err);
    return { ...keep, message: "Couldn't create your account. Please try again." };
  }
  if (!session.ok) {
    // The account exists, but logging straight in didn't work (e.g. this
    // IP hit the login limit). Rare; send them to the login form rather
    // than retrying sign-up into a 409.
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  await startSession(session.session);
  // The header (in the root layout) shows who's logged in; a redirect alone
  // doesn't re-render it.
  revalidatePath("/", "layout");
  redirect(next);
}

export async function logIn(_prevState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = field(formData, "email").trim();
  const password = field(formData, "password");
  const next = safeNextPath(formData.get("next"));

  let session;
  try {
    session = await createSession(email, password, await clientIp());
  } catch (err) {
    console.error("logIn failed:", err);
    return { email, message: "Couldn't log you in. Please try again." };
  }
  if (!session.ok) {
    return {
      email,
      message: session.reason === "rate-limited" ? session.message : "That email and password don't match an account.",
    };
  }

  await startSession(session.session);
  revalidatePath("/", "layout");
  redirect(next);
}

export async function logOut(): Promise<void> {
  const token = await getSessionToken();
  if (token) {
    try {
      await deleteSession(token);
    } catch (err) {
      // Still clear the cookie: the visitor asked to be logged out of this
      // browser, and the session expires on its own.
      console.error("logOut couldn't end the session in the users service:", err);
    }
  }
  await clearSessionCookie();
  await forgetCart();
  revalidatePath("/", "layout");
  redirect("/");
}
