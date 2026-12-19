import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCartForm } from "@/components/add-to-cart-form";
import { getStock } from "@/lib/api/inventory";
import { getProductById } from "@/lib/api/products";
import { formatPrice } from "@/lib/format";

// Stock lives in the inventory service (ECOM-30). Its outage shouldn't take
// the product page down with it.
async function getStockOrUnknown(productId: string): Promise<number | "unknown"> {
  try {
    return await getStock(productId);
  } catch (err) {
    console.error(`Couldn't load stock for product ${productId}:`, err);
    return "unknown";
  }
}

export default async function ProductPage(props: PageProps<"/products/[id]">) {
  const { id } = await props.params;
  const [product, stock] = await Promise.all([getProductById(id), getStockOrUnknown(id)]);

  if (!product) {
    notFound();
  }

  return (
    <article className="flex flex-col gap-4">
      <Link href="/" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
        ← All products
      </Link>
      <h1 className="text-2xl font-semibold">{product.name}</h1>
      <p className="text-xl font-semibold">{formatPrice(product.price)}</p>
      <p className="max-w-prose text-zinc-700 dark:text-zinc-300">{product.description}</p>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {stock === "unknown"
          ? "Stock information is unavailable right now"
          : stock > 0
            ? `${stock} in stock`
            : "Out of stock"}{" "}
        · SKU {product.sku}
      </p>
      {/* Unknown stock still allows adding: inventory checks again when the
          order is processed, and an outage shouldn't stop every sale. */}
      <AddToCartForm
        productId={product.id}
        inStock={stock === "unknown" || stock > 0}
        maxQuantity={stock === "unknown" ? undefined : Math.min(stock, 99)}
      />
    </article>
  );
}
