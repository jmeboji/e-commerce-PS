"use server";

import { revalidatePath } from "next/cache";
import { cancelOrder, deliverOrder, shipOrder, type AdvanceResult } from "@/lib/api/orders";
import { requireAdmin } from "@/lib/auth";

export type ShipFormState = { message: string; values?: { carrier: string; trackingNumber: string } };

const FAILED: Record<Exclude<AdvanceResult, { ok: true }>["reason"], string> = {
  conflict: "This order's status has changed since the page loaded. Reload to see it.",
  "not-found": "This order no longer exists.",
  invalid: "The orders service rejected these details.",
  unavailable: "Couldn't reach inventory to return the stock, so nothing changed. Please try again.",
};

function refresh(id: string) {
  revalidatePath("/orders");
  revalidatePath(`/orders/${id}`);
}

export async function shipOrderAction(id: string, _prev: ShipFormState, formData: FormData): Promise<ShipFormState> {
  await requireAdmin();
  const values = {
    carrier: String(formData.get("carrier") ?? "").trim(),
    trackingNumber: String(formData.get("trackingNumber") ?? "").trim(),
  };
  if (!values.carrier) return { message: "Enter the carrier.", values };
  if (!values.trackingNumber) return { message: "Enter the tracking number.", values };
  if (values.carrier.length > 50) return { message: "Keep the carrier to 50 characters.", values };
  if (values.trackingNumber.length > 100) return { message: "Keep the tracking number to 100 characters.", values };

  let result;
  try {
    result = await shipOrder(id, values);
  } catch (err) {
    console.error(`shipOrder ${id} failed:`, err);
    return { message: "Couldn't mark the order as shipped. Please try again.", values };
  }
  if (!result.ok) return { message: FAILED[result.reason], values };
  refresh(id);
  return { message: "" };
}

export async function deliverOrderAction(id: string): Promise<{ message: string }> {
  await requireAdmin();
  let result;
  try {
    result = await deliverOrder(id);
  } catch (err) {
    console.error(`deliverOrder ${id} failed:`, err);
    return { message: "Couldn't mark the order as delivered. Please try again." };
  }
  if (!result.ok) return { message: FAILED[result.reason] };
  refresh(id);
  return { message: "" };
}

export async function cancelOrderAction(id: string): Promise<{ message: string }> {
  await requireAdmin();
  let result;
  try {
    result = await cancelOrder(id);
  } catch (err) {
    console.error(`cancelOrder ${id} failed:`, err);
    return { message: "Couldn't cancel the order. Please try again." };
  }
  if (!result.ok) return { message: FAILED[result.reason] };
  refresh(id);
  return { message: "" };
}
