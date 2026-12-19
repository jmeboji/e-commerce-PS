"use client";

import { useActionState } from "react";
import { placeOrder, type CheckoutState } from "@/app/cart/actions";

const initialState: CheckoutState = { message: "" };

// blocked: some line asks for more than is in stock (the cart page says
// which); placeOrder checks again anyway.
export function CheckoutButton({ blocked = false }: { blocked?: boolean }) {
  const [state, formAction, pending] = useActionState(placeOrder, initialState);

  return (
    <form action={formAction} className="flex flex-col items-end gap-2">
      <button
        type="submit"
        // Disabled while pending so a double click can't place two orders:
        // orders has no idempotency key, and both requests would read the
        // cart before either clears it.
        disabled={pending || blocked}
        className="rounded-md bg-foreground px-6 py-3 font-medium text-background disabled:opacity-60"
      >
        {pending ? "Placing order…" : "Checkout"}
      </button>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.message || (blocked ? "Some items aren't available in those quantities. Fix the lines marked above to check out." : "")}
      </p>
    </form>
  );
}
