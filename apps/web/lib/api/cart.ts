import { env } from "@/lib/env";
import { serviceFetch } from "@/lib/api/service-fetch";

export interface CartItemResponse {
  id: string;
  cartId: string;
  productId: string;
  quantity: number;
  price: string;
  createdAt: string;
  updatedAt: string;
}

export interface CartResponse {
  id: string;
  userId: string;
  items: CartItemResponse[];
  createdAt: string;
  updatedAt: string;
}

export async function createCart(userId: string): Promise<CartResponse> {
  const res = await serviceFetch(`${env.CART_URL}/carts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });
  if (!res.ok) throw new Error(`Cart service responded with ${res.status}`);
  return (await res.json()) as CartResponse;
}

export async function getCartById(cartId: string): Promise<CartResponse | null> {
  const res = await serviceFetch(`${env.CART_URL}/carts/${cartId}`, { cache: "no-store" });
  // 400 is cart rejecting a malformed (non-UUID) id, e.g. a tampered
  // cookie. No cart can have that id, so it's the same answer as 404.
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Cart service responded with ${res.status}`);
  return (await res.json()) as CartResponse;
}

export async function addItemToCart(
  cartId: string,
  productId: string,
  quantity: number,
): Promise<CartItemResponse> {
  const res = await serviceFetch(`${env.CART_URL}/carts/${cartId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, quantity }),
  });
  if (!res.ok) throw new Error(`Cart service responded with ${res.status}`);
  return (await res.json()) as CartItemResponse;
}

export async function clearCart(cartId: string): Promise<void> {
  const res = await serviceFetch(`${env.CART_URL}/carts/${cartId}/items`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Cart service responded with ${res.status}`);
}

// null means the product isn't in the cart (any more), e.g. removed in
// another tab.
export async function updateCartItemQuantity(
  cartId: string,
  productId: string,
  quantity: number,
): Promise<CartItemResponse | null> {
  const res = await serviceFetch(`${env.CART_URL}/carts/${cartId}/items/${productId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quantity }),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cart service responded with ${res.status}`);
  return (await res.json()) as CartItemResponse;
}

export async function removeCartItem(cartId: string, productId: string): Promise<void> {
  const res = await serviceFetch(`${env.CART_URL}/carts/${cartId}/items/${productId}`, { method: "DELETE" });
  // 404: already gone, which is what the caller wanted.
  if (res.status === 404) return;
  if (!res.ok) throw new Error(`Cart service responded with ${res.status}`);
}

// Moves the source cart's items into the target and deletes the source.
export async function mergeCarts(targetCartId: string, sourceCartId: string): Promise<CartResponse> {
  const res = await serviceFetch(`${env.CART_URL}/carts/${targetCartId}/merge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sourceCartId }),
  });
  if (!res.ok) throw new Error(`Cart service responded with ${res.status}`);
  return (await res.json()) as CartResponse;
}
