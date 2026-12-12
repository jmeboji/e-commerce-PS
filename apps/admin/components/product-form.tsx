"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { ProductFormState, ProductFormValues } from "@/app/products/actions";

const inputClass = "rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/25";

// Shared by "new" and "edit". action is the create action, or the update
// action bound to the product id. initial fills the fields when editing.
export function ProductForm({
  action,
  initial,
  submitLabel,
}: {
  action: (prev: ProductFormState, formData: FormData) => Promise<ProductFormState>;
  initial?: ProductFormValues;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, { message: "", values: initial });
  const v = state.values;
  // Remount the fields when the server sends values back, so they show them.
  const k = JSON.stringify(v ?? {});

  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-4" key={k}>
      <label className="flex flex-col gap-1 text-sm">
        Name
        <input name="name" required defaultValue={v?.name} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Description
        <textarea name="description" required rows={4} defaultValue={v?.description} className={inputClass} />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          Price (USD)
          <input name="price" required inputMode="decimal" placeholder="19.99" defaultValue={v?.price} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          SKU
          <input name="sku" required defaultValue={v?.sku} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Stock
          <input name="stock" required inputMode="numeric" defaultValue={v?.stock ?? "0"} className={inputClass} />
        </label>
      </div>
      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60"
        >
          {pending ? "Saving…" : submitLabel}
        </button>
        <Link href="/products" className="text-sm hover:underline">
          Cancel
        </Link>
      </div>
      <p aria-live="polite" className="text-sm text-red-600 dark:text-red-400">
        {state.message}
      </p>
    </form>
  );
}
