import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { createCart, getCartById, mergeCarts, type CartResponse } from "@/lib/api/cart";
import { getCurrentUser } from "@/lib/auth";

// Guest identity and cart live in httpOnly cookies: every service call is
// made server-side (the backends don't enable CORS), so the browser never
// needs to read them, only send them back.
const GUEST_ID_COOKIE = "guest_id";
const CART_ID_COOKIE = "cart_id";

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
} as const;

// Whose cart this browser should see: the account's when logged in, the
// guest's otherwise. A cart's userId is one of these two kinds of id.
async function currentCartOwner(): Promise<string | null> {
  const user = await getCurrentUser();
  return user?.id ?? (await getGuestId());
}

// Read-only, safe in Server Components. Returns null when there's no cart
// yet, the cookie points at a cart that no longer exists, or the cart isn't
// the current visitor's (an account's cart after logging out, or a tampered
// cookie). It can't repair the cookie (cookies can only be set in a Server
// Action); the next addToCart does that.
export async function getCurrentCart(): Promise<CartResponse | null> {
  const cartId = (await cookies()).get(CART_ID_COOKIE)?.value;
  if (!cartId) return null;
  const [cart, owner] = await Promise.all([getCartById(cartId), currentCartOwner()]);
  return cart && cart.userId === owner ? cart : null;
}

export async function getGuestId(): Promise<string | null> {
  return (await cookies()).get(GUEST_ID_COOKIE)?.value ?? null;
}

// Server Actions only. Carts are created lazily, on the first add, so
// visitors who only browse don't each leave an empty cart row behind.
export async function getOrCreateCart(): Promise<CartResponse> {
  const existing = await getCurrentCart();
  if (existing) return existing;

  const cookieStore = await cookies();
  const user = await getCurrentUser();
  if (user) {
    // Get-or-create: finds the account's cart if another device made it.
    const cart = await createCart(user.id);
    cookieStore.set(CART_ID_COOKIE, cart.id, cookieOptions);
    return cart;
  }

  const guestId = cookieStore.get(GUEST_ID_COOKIE)?.value ?? `guest-${randomUUID()}`;
  const cart = await createCart(guestId);

  cookieStore.set(GUEST_ID_COOKIE, guestId, cookieOptions);
  cookieStore.set(CART_ID_COOKIE, cart.id, cookieOptions);
  return cart;
}

// Server Actions only, right after logging in or signing up. Moves this
// browser's guest cart (if it has items) into the account's cart, and points
// the cart cookie at the account's cart. userId is passed in because
// getCurrentUser was cached for this request before the session cookie
// was set.
export async function adoptGuestCart(userId: string): Promise<void> {
  const cookieStore = await cookies();
  const cartId = cookieStore.get(CART_ID_COOKIE)?.value;
  const guestId = cookieStore.get(GUEST_ID_COOKIE)?.value;

  const accountCart = await createCart(userId);
  const guestCart = cartId ? await getCartById(cartId) : null;
  // Only a cart that belongs to this browser's guest. The cookie can point
  // at an account's cart (e.g. after a previous login), which isn't ours to
  // merge away.
  if (guestCart && guestCart.userId === guestId && guestCart.id !== accountCart.id && guestCart.items.length > 0) {
    await mergeCarts(accountCart.id, guestCart.id);
  }
  cookieStore.set(CART_ID_COOKIE, accountCart.id, cookieOptions);
}

// Server Actions only, at logout: the account's cart stays with the
// account. The guest id stays, so the browser is the same guest as before.
export async function forgetCart(): Promise<void> {
  (await cookies()).delete(CART_ID_COOKIE);
}
