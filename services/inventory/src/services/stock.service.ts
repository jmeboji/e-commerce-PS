import { prisma } from "../db/prisma.js";
import { HttpError } from "../middleware/error-handler.js";
import type { ProductChangedEvent } from "../schemas/inventory.schema.js";

// Inventory is the one owner of stock (ECOM-30). Rows appear when products
// announces a new product, go when it announces a deletion, are set by the
// admin app, and are decremented by OrderCreated (inventory.service.ts).

export async function getStock(productId: string) {
  const row = await prisma.inventory.findUnique({ where: { productId } });
  if (!row) {
    throw new HttpError(404, `No stock record for product ${productId}`);
  }
  return { productId: row.productId, stock: row.stock };
}

// Products with no row are left out; callers treat a missing product as
// no stock.
export async function listStock(productIds: string[]) {
  const rows = await prisma.inventory.findMany({ where: { productId: { in: productIds } } });
  return rows.map((row) => ({ productId: row.productId, stock: row.stock }));
}

// Upsert: also how a product created before inventory listened for
// ProductChanged gets its first row.
export async function setStock(productId: string, stock: number) {
  const row = await prisma.inventory.upsert({
    where: { productId },
    update: { stock },
    create: { productId, stock },
  });
  return { productId: row.productId, stock: row.stock };
}

// Idempotent per SQS message, in one transaction with the marker, like
// processOrderCreated.
// - created: create the row with the product's starting stock, but never
//   overwrite an existing one (a redelivered or backfilled event mustn't
//   undo sales or admin edits)
// - deleted: remove the row if there is one, and remember the product is
//   gone, so a "created" arriving late (SQS doesn't guarantee order) can't
//   bring the row back
// - updated: nothing; name/price changes don't touch stock
export async function processProductChanged(messageId: string, event: ProductChangedEvent) {
  await prisma.$transaction(async (tx) => {
    const alreadyProcessed = await tx.processedMessage.findUnique({ where: { messageId } });
    if (alreadyProcessed) return;

    if (event.eventType === "created") {
      const deleted = await tx.deletedProduct.findUnique({ where: { productId: event.productId } });
      if (!deleted) {
        await tx.inventory.upsert({
          where: { productId: event.productId },
          update: {},
          create: { productId: event.productId, stock: event.initialStock ?? 0 },
        });
      }
    } else if (event.eventType === "deleted") {
      await tx.inventory.deleteMany({ where: { productId: event.productId } });
      await tx.deletedProduct.upsert({
        where: { productId: event.productId },
        update: {},
        create: { productId: event.productId },
      });
    }

    await tx.processedMessage.create({ data: { messageId } });
  });
}
