"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, createUser, deleteSession } from "@/lib/api/users";
import { clearSessionCookie, getSessionToken, safeNextPath, setSessionCookie } from "@/lib/auth";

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
    session = await createSession(email, password);
  } catch (err) {
    console.error("signUp failed:", err);
    return { ...keep, message: "Couldn't create your account. Please try again." };
  }
  if (!session) {
    // The account exists, but logging straight in didn't work. Rare; send
    // them to the login form rather than retrying sign-up into a 409.
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  await setSessionCookie(session.token, session.expiresAt);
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
    session = await createSession(email, password);
  } catch (err) {
    console.error("logIn failed:", err);
    return { email, message: "Couldn't log you in. Please try again." };
  }
  if (!session) {
    return { email, message: "That email and password don't match an account." };
  }

  await setSessionCookie(session.token, session.expiresAt);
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
  revalidatePath("/", "layout");
  redirect("/");
}
