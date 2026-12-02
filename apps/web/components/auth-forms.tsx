"use client";

import Link from "next/link";
import { useActionState } from "react";
import { logIn, signUp, type AuthFormState } from "@/app/account/actions";

const initialState: AuthFormState = { message: "" };

const inputClass = "rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/25";
const buttonClass = "rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60";

// Forms key on the returned state's values, so after an error they keep
// what was typed (except the password, which is never sent back).
export function SignUpForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signUp, initialState);

  return (
    <form action={formAction} className="flex max-w-sm flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1 text-sm">
        Name
        <input name="name" autoComplete="name" required defaultValue={state.name} key={`name-${state.name}`} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Email
        <input name="email" type="email" autoComplete="email" required defaultValue={state.email} key={`email-${state.email}`} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Password
        <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} className={inputClass} />
        <span className="text-zinc-600 dark:text-zinc-400">At least 8 characters.</span>
      </label>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating account…" : "Create account"}
      </button>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.message}
      </p>
      <p className="text-sm">
        Already have an account?{" "}
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="underline">
          Log in
        </Link>
      </p>
    </form>
  );
}

export function LogInForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(logIn, initialState);

  return (
    <form action={formAction} className="flex max-w-sm flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex flex-col gap-1 text-sm">
        Email
        <input name="email" type="email" autoComplete="email" required defaultValue={state.email} key={`email-${state.email}`} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </label>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Logging in…" : "Log in"}
      </button>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.message}
      </p>
      <p className="text-sm">
        New here?{" "}
        <Link href={`/signup?next=${encodeURIComponent(next)}`} className="underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
