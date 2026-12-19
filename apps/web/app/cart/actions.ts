"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addItemToCart, clearCart, removeCartItem, updateCartItemQuantity } from "@/lib/api/cart";
import { createOrder } from "@/lib/api/orders";
import { getCurrentCart, getOrCreateCart } from "@/lib/cart-session";
import { findShortages, type StockShortage } from "@/lib/stock-check";

export type AddToCartState = { status: "idle" | "added" | "error"; message: string };

const MAX_QUANTITY = 99;

export async function addToCart(
  _prevState: AddToCartState,
  formData: FormData,
): Promise<AddToCartState> {
  // Server Actions are reachable by direct POST, not just this form, so
  // validate here rather than trusting the input's min/max.
  const productId = formData.get("productId");
  const quantity = Number(formData.get("quantity"));
  if (typeof productId !== "string" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    return { status: "error", message: `Choose a quantity between 1 and ${MAX_QUANTITY}.` };
  }

  try {
    // Count what's already in the cart: adding 2 to a cart holding 2 needs 4.
    const inCart = (await getCurrentCart())?.items.find((i) => i.productId === productId)?.quantity ?? 0;
    const [short] = (await findShortages([{ productId, quantity: inCart + quantity }])) ?? [];
    if (short) {
      return {
        status: "error",
        message:
          short.available === 0
            ? "Sorry, this is out of stock."
            : inCart > 0
              ? `Only ${short.available} left, and you already have ${inCart} in your cart.`
              : `Only ${short.available} left.`,
      };
    }

    const cart = await getOrCreateCart();
    await addItemToCart(cart.id, productId, quantity);
  } catch (err) {
    console.error(`addToCart failed for product ${productId}:`, err);
    return { status: "error", message: "Couldn't add this to your cart. Please try again." };
  }

  refresh();
  return { status: "added", message: quantity === 1 ? "Added to cart." : `Added ${quantity} to cart.` };
}

export async function clearCurrentCart(): Promise<void> {
  const cart = await getCurrentCart();
  if (!cart) return;
  await clearCart(cart.id);
  refresh();
}

export type CartItemState = { message: string };

// Both item actions act on the cart in the visitor's own cookie; only the
// productId comes from the form, so nobody can edit someone else's cart.
export async function updateCartItem(
  _prevState: CartItemState,
  formData: FormData,
): Promise<CartItemState> {
  const productId = formData.get("productId");
  const quantity = Number(formData.get("quantity"));
  if (typeof productId !== "string" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    return { message: `Choose a quantity between 1 and ${MAX_QUANTITY}.` };
  }

  try {
    const [short] = (await findShortages([{ productId, quantity }])) ?? [];
    if (short) {
      return { message: short.available === 0 ? "Sorry, this is out of stock." : `Only ${short.available} left.` };
    }
    const cart = await getCurrentCart();
    const item = cart && (await updateCartItemQuantity(cart.id, productId, quantity));
    if (!item) {
      refresh();
      return { message: "This item is no longer in your cart." };
    }
  } catch (err) {
    console.error(`updateCartItem failed for product ${productId}:`, err);
    return { message: "Couldn't update this item. Please try again." };
  }

  refresh();
  return { message: "" };
}

export async function removeFromCart(
  _prevState: CartItemState,
  formData: FormData,
): Promise<CartItemState> {
  const productId = formData.get("productId");
  if (typeof productId !== "string") return { message: "" };

  try {
    const cart = await getCurrentCart();
    if (cart) await removeCartItem(cart.id, productId);
  } catch (err) {
    console.error(`removeFromCart failed for product ${productId}:`, err);
    return { message: "Couldn't remove this item. Please try again." };
  }

  refresh();
  return { message: "" };
}

export type CheckoutState = { message: string };

export async function placeOrder(): Promise<CheckoutState> {
  const cart = await getCurrentCart();
  if (!cart || cart.items.length === 0) {
    return { message: "Your cart is empty." };
  }

  // Last check before ordering (ECOM-33): stock may have dropped since the
  // items were added. The cart page shows which lines are short.
  const shortages: StockShortage[] = (await findShortages(cart.items)) ?? [];
  if (shortages.length > 0) {
    refresh();
    return {
      message:
        shortages.length === 1
          ? "One item in your cart isn't available in that quantity any more. Update it and try again."
          : `${shortages.length} items in your cart aren't available in those quantities any more. Update them and try again.`,
    };
  }

  let orderId: string;
  try {
    // userId comes from the cart, not the request, so an order is always
    // placed for the cart's own guest.
    const order = await createOrder(cart.userId, cart.id);
    orderId = order.id;
  } catch (err) {
    console.error(`placeOrder failed for cart ${cart.id}:`, err);
    return { message: "Couldn't place your order. Please try again." };
  }

  // orders cleared the cart, but the header's cart count lives in the root
  // layout, which a redirect alone doesn't re-render. Invalidate it first.
  revalidatePath("/", "layout");
  // Outside the try: redirect() works by throwing.
  redirect(`/orders/${orderId}`);
}
