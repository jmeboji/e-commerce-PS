import { env } from "@/lib/env";

// Stock is owned by the inventory service (ECOM-30), not products.
// A product with no stock record (e.g. created moments ago, before
// inventory has caught up) counts as 0.
export async function getStock(productId: string): Promise<number> {
  const res = await fetch(`${env.INVENTORY_URL}/inventory/${productId}`, { cache: "no-store" });
  if (res.status === 404 || res.status === 400) return 0;
  if (!res.ok) throw new Error(`Inventory service responded with ${res.status}`);
  return ((await res.json()) as { stock: number }).stock;
}
