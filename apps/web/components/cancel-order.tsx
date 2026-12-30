"use client";

import { useActionState, useState } from "react";

// Two steps, so one stray click can't cancel an order.
export function CancelOrder({ action }: { action: (prev: { message: string }) => Promise<{ message: string }> }) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(action, { message: "" });

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="self-start text-sm text-red-600 hover:underline dark:text-red-400">
        Cancel order
      </button>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border border-red-600/40 p-4">
      <p className="text-sm">Cancel this order? Nothing will be sent. This can&apos;t be undone.</p>
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Cancelling…" : "Yes, cancel it"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className="text-sm hover:underline">
          Keep my order
        </button>
      </div>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.message}
      </p>
    </form>
  );
}
