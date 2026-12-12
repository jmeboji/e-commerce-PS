"use client";

import { useActionState, useState } from "react";

// Two steps, so one stray click can't delete a product.
export function DeleteProduct({
  action,
  name,
}: {
  action: (prev: { message: string }) => Promise<{ message: string }>;
  name: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState(action, { message: "" });

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="self-start text-sm text-red-600 hover:underline dark:text-red-400">
        Delete product
      </button>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border border-red-600/40 p-4">
      <p className="text-sm">
        Delete <strong>{name}</strong>? It disappears from the shop and search. Carts holding it will show it as no
        longer available; past orders keep their own copy of the price.
      </p>
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Deleting…" : "Yes, delete it"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className="text-sm hover:underline">
          Keep it
        </button>
      </div>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.message}
      </p>
    </form>
  );
}
