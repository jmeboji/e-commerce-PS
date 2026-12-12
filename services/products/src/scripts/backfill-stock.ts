// One-off for ECOM-30: copies each product's stock (the deprecated
// products.stock column) into the inventory service, by publishing a
// "created" ProductChanged event for every product with initialStock set.
//   pnpm backfill-stock
// Safe to run more than once: inventory only creates rows that don't exist
// yet, so it never overwrites stock that has since been sold or edited.
// recommendations treats "created" as an upsert, so it just re-embeds.
// Needs the inventory worker running (or run before it; the events wait in
// its queue). After it has run everywhere, the column can be dropped.
import "dotenv/config";
import { publishProductChanged } from "../clients/sns.client.js";
import { prisma } from "../db/prisma.js";

// This package compiles to CommonJS, so no top-level await.
async function main() {
  try {
    const products = await prisma.product.findMany({ omit: { stock: false } });
    for (const product of products) {
      await publishProductChanged({
        eventType: "created",
        productId: product.id,
        name: product.name,
        description: product.description,
        initialStock: product.stock,
      });
      console.log(`${product.sku}  ${product.name}: ${product.stock}`);
    }
    console.log(`Published ${products.length} product(s) for inventory to pick up.`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
