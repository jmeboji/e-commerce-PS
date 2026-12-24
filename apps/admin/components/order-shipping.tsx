"use client";

import { useActionState } from "react";
import type { ShipFormState } from "@/app/orders/actions";

const input = "rounded-md border border-black/15 bg-transparent px-3 py-2 dark:border-white/20";
const button = "self-start rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-60";

// Shown on a CONFIRMED order (stock reserved, so it can be sent).
export function ShipOrderForm({ action }: { action: (prev: ShipFormState, formData: FormData) => Promise<ShipFormState> }) {
  const [state, formAction, pending] = useActionState(action, { message: "" });
  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border border-black/10 p-4 dark:border-white/15">
      <h2 className="font-medium">Ship this order</h2>
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Carrier
          <input name="carrier" required maxLength={50} defaultValue={state.values?.carrier} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Tracking number
          <input name="trackingNumber" required maxLength={100} defaultValue={state.values?.trackingNumber} className={input} />
        </label>
      </div>
      <button type="submit" disabled={pending} className={button}>
        {pending ? "Saving…" : "Mark as shipped"}
      </button>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.message}
      </p>
    </form>
  );
}

// Shown on a SHIPPED order.
export function DeliverOrderButton({ action }: { action: (prev: { message: string }) => Promise<{ message: string }> }) {
  const [state, formAction, pending] = useActionState(action, { message: "" });
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <button type="submit" disabled={pending} className={button}>
        {pending ? "Saving…" : "Mark as delivered"}
      </button>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.message}
      </p>
    </form>
  );
}
