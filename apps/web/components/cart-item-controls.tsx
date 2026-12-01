"use client";

import { useActionState } from "react";
import { removeFromCart, updateCartItem, type CartItemState } from "@/app/cart/actions";

const initialState: CartItemState = { message: "" };

// Render with a key that includes the quantity, so a successful update
// remounts this and the input's defaultValue picks up the new quantity.
export function CartItemControls({ productId, quantity }: { productId: string; quantity: number }) {
  const [updateState, updateAction, updating] = useActionState(updateCartItem, initialState);
  const [removeState, removeAction, removing] = useActionState(removeFromCart, initialState);
  const pending = updating || removing;
  const message = updateState.message || removeState.message;

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <form action={updateAction} className="flex items-center gap-2">
        <input type="hidden" name="productId" value={productId} />
        <label className="sr-only" htmlFor={`quantity-${productId}`}>
          Quantity
        </label>
        <input
          id={`quantity-${productId}`}
          type="number"
          name="quantity"
          defaultValue={quantity}
          min={1}
          max={99}
          required
          className="w-16 rounded-md border border-black/20 bg-transparent px-2 py-1 dark:border-white/25"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md border border-black/20 px-3 py-1 hover:bg-black/5 disabled:opacity-60 dark:border-white/25 dark:hover:bg-white/10"
        >
          {updating ? "Updating…" : "Update"}
        </button>
      </form>
      <form action={removeAction}>
        <input type="hidden" name="productId" value={productId} />
        <button type="submit" disabled={pending} className="underline disabled:opacity-60">
          {removing ? "Removing…" : "Remove"}
        </button>
      </form>
      <p aria-live="polite" className="basis-full text-red-600 dark:text-red-400">
        {message}
      </p>
    </div>
  );
}
