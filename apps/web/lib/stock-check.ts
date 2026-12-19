import { listStock } from "@/lib/api/inventory";

export interface StockShortage {
  productId: string;
  requested: number;
  available: number;
}

// Checks cart-like lines against current stock (ECOM-33), so the shop can
// stop an order that inventory would reject. Returns the lines that ask for
// more than is in stock, or null if stock can't be checked right now: then
// the caller lets the action through, as the product page does, and
// inventory's own check when the order is processed (ECOM-31) still
// decides. That check is the real guarantee; this one just makes a
// rejection rare.
export async function findShortages(
  lines: { productId: string; quantity: number }[],
): Promise<StockShortage[] | null> {
  if (lines.length === 0) return [];
  let stock: Map<string, number>;
  try {
    stock = await listStock(lines.map((l) => l.productId));
  } catch (err) {
    console.error("Couldn't check stock; allowing the action:", err);
    return null;
  }
  // A product can appear on more than one line; check the total.
  const requested = new Map<string, number>();
  for (const l of lines) requested.set(l.productId, (requested.get(l.productId) ?? 0) + l.quantity);
  return [...requested]
    .map(([productId, quantity]) => ({ productId, requested: quantity, available: stock.get(productId) ?? 0 }))
    .filter((s) => s.requested > s.available);
}

// "Only 3 left" / "Out of stock".
export function availabilityText(available: number): string {
  return available === 0 ? "Out of stock" : `Only ${available} left`;
}
