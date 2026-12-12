"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setStock } from "@/lib/api/inventory";
import { createProduct, deleteProduct, updateProduct, type ProductInput } from "@/lib/api/products";
import { requireAdmin } from "@/lib/auth";

// Field values come back on an error so the form keeps what was typed.
export type ProductFormValues = { name: string; description: string; price: string; sku: string; stock: string };
export type ProductFormState = { message: string; values?: ProductFormValues };

const MAX_STOCK = 1_000_000;

function readValues(formData: FormData): ProductFormValues {
  const get = (name: string) => String(formData.get(name) ?? "").trim();
  return { name: get("name"), description: get("description"), price: get("price"), sku: get("sku"), stock: get("stock") };
}

// The products service validates too; this gives the admin a message per
// field instead of a generic "invalid", and keeps price to whole cents
// (the column is decimal(10,2), which would silently round 9.999).
function validate(values: ProductFormValues): { input: ProductInput; stock: number } | { message: string } {
  if (!values.name) return { message: "Enter a name." };
  if (!values.description) return { message: "Enter a description." };
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(values.price) || Number(values.price) <= 0) {
    return { message: "Enter a price above 0, with at most two decimal places (e.g. 19.99)." };
  }
  if (!values.sku) return { message: "Enter a SKU." };
  if (!/^\d+$/.test(values.stock) || Number(values.stock) > MAX_STOCK) {
    return { message: `Enter stock as a whole number from 0 to ${MAX_STOCK.toLocaleString("en-US")}.` };
  }
  return {
    input: {
      name: values.name,
      description: values.description,
      price: Number(values.price),
      sku: values.sku,
    },
    stock: Number(values.stock),
  };
}

const MESSAGES = {
  "sku-taken": "Another product already uses this SKU.",
  invalid: "The products service rejected these details. Check each field.",
  "not-found": "This product no longer exists.",
} as const;

// The shop reads products at request time, so it needs no revalidation;
// these refresh the admin's own product pages.
function refreshProductPages(id?: string) {
  revalidatePath("/products");
  if (id) revalidatePath(`/products/${id}`);
}

export async function createProductAction(_prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
  await requireAdmin();
  const values = readValues(formData);
  const checked = validate(values);
  if ("message" in checked) return { message: checked.message, values };

  let result;
  try {
    // The starting stock travels with the created event to inventory.
    result = await createProduct({ ...checked.input, stock: checked.stock });
  } catch (err) {
    console.error("createProduct failed:", err);
    return { message: "Couldn't save the product. Please try again.", values };
  }
  if (!result.ok) return { message: MESSAGES[result.reason], values };

  // The created event will give inventory the same starting stock, but a
  // moment later; setting it now means the list the admin lands on already
  // shows it. Inventory's event handling never overwrites an existing row,
  // so whichever write comes first, the result is the same. If this one
  // fails, the event still creates the row.
  try {
    await setStock(result.product.id, checked.stock);
  } catch (err) {
    console.error(`setStock for new product ${result.product.id} failed; the created event will set it:`, err);
  }

  refreshProductPages();
  redirect(`/products?created=${result.product.id}`);
}

export async function updateProductAction(
  id: string,
  _prev: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  await requireAdmin();
  const values = readValues(formData);
  const checked = validate(values);
  if ("message" in checked) return { message: checked.message, values };

  let result;
  try {
    result = await updateProduct(id, checked.input);
  } catch (err) {
    console.error(`updateProduct ${id} failed:`, err);
    return { message: "Couldn't save the product. Please try again.", values };
  }
  if (!result.ok) return { message: MESSAGES[result.reason], values };

  // Two services, so two writes. Details first: if stock then fails, say
  // exactly what was and wasn't saved.
  try {
    await setStock(id, checked.stock);
  } catch (err) {
    console.error(`setStock ${id} failed:`, err);
    refreshProductPages(id);
    return { message: "Saved the product details, but couldn't update stock. Please try saving again.", values };
  }

  refreshProductPages(id);
  redirect(`/products?updated=${id}`);
}

export async function deleteProductAction(id: string): Promise<{ message: string }> {
  await requireAdmin();
  try {
    // Already gone counts as done.
    await deleteProduct(id);
  } catch (err) {
    console.error(`deleteProduct ${id} failed:`, err);
    return { message: "Couldn't delete the product. Please try again." };
  }
  refreshProductPages(id);
  redirect("/products?deleted=1");
}
