"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSession, deleteSession } from "@/lib/api/users";
import { clearSessionCookie, clientIp, getSessionToken, setSessionCookie } from "@/lib/auth";

export type LoginState = { message: string; email?: string };

const NOT_ADMIN = "This account doesn't have admin access.";

export async function logIn(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  let result;
  try {
    result = await createSession(email, password, await clientIp());
    if (result.ok && result.session.user.role !== "ADMIN") {
      // The password was right but the account isn't an admin: end the
      // session the login just created rather than leave it unused.
      await deleteSession(result.session.token);
      return { email, message: NOT_ADMIN };
    }
  } catch (err) {
    console.error("Admin logIn failed:", err);
    return { email, message: "Couldn't log you in. Please try again." };
  }
  if (!result.ok) {
    return {
      email,
      message: result.reason === "rate-limited" ? result.message : "That email and password don't match an account.",
    };
  }

  await setSessionCookie(result.session.token, result.session.expiresAt);
  revalidatePath("/", "layout");
  redirect("/");
}

export async function logOut(): Promise<void> {
  const token = await getSessionToken();
  if (token) {
    try {
      await deleteSession(token);
    } catch (err) {
      // Still clear the cookie; the session expires on its own.
      console.error("Admin logOut couldn't end the session in the users service:", err);
    }
  }
  await clearSessionCookie();
  revalidatePath("/", "layout");
  redirect("/login");
}
