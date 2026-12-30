"use server";

import { revalidatePath } from "next/cache";
import { cancelOrder, getOrderById } from "@/lib/api/orders";
import { getCurrentUser } from "@/lib/auth";
import { getGuestId } from "@/lib/cart-session";

// ECOM-37. Server Actions can be called with any id, so ownership is
// checked here exactly as the order page checks it: the account that
// placed the order, or the guest (this browser) that did. Anyone else gets
// the same answer as a missing order.
export async function cancelOrderAction(orderId: string): Promise<{ message: string }> {
  const [order, user, guestId] = await Promise.all([getOrderById(orderId), getCurrentUser(), getGuestId()]);
  const owners = [user?.id, guestId].filter(Boolean);
  if (!order || !owners.includes(order.userId)) return { message: "We couldn't find this order." };

  let result;
  try {
    result = await cancelOrder(orderId);
  } catch (err) {
    console.error(`cancelOrder ${orderId} failed:`, err);
    return { message: "Couldn't cancel the order. Please try again." };
  }
  if (!result.ok) {
    return {
      message:
        result.reason === "conflict"
          ? "This order can no longer be cancelled; it may already have shipped. Reload to see its status."
          : "Couldn't cancel the order right now. Please try again in a moment.",
    };
  }
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  return { message: "" };
}
