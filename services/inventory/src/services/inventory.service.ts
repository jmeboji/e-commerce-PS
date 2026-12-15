import { Prisma, type StockReservation } from "../generated/prisma/index.js";
import { prisma } from "../db/prisma.js";
import type { OrderCreatedEvent, Shortage, StockResultEvent } from "../schemas/inventory.schema.js";

// Thrown inside the reservation transaction to roll back every decrement
// made so far, then caught to record the rejection.
class ShortageError extends Error {
  constructor(public shortages: Shortage[]) {
    super("insufficient stock");
  }
}

function isUniqueViolation(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

function toResult(reservation: StockReservation): StockResultEvent {
  return reservation.status === "RESERVED"
    ? { eventType: "reserved", orderId: reservation.orderId }
    : { eventType: "rejected", orderId: reservation.orderId, shortages: reservation.shortages as Shortage[] };
}

// Reserves stock for an order, all or nothing, and returns the outcome for
// the caller to announce (ECOM-31):
// - every product covered: stock is decremented and the order RESERVED
// - any product short (or with no stock record at all): nothing is
//   decremented and the order REJECTED, listing what was short. That's a
//   normal outcome, not an error, so the message isn't retried into the DLQ
//
// The outcome is stored per order (StockReservation), in the same
// transaction as the decrements. A repeat delivery of the same order, from
// SQS redelivery after a failed announcement or orders publishing twice,
// returns the stored outcome without touching stock, so the caller can
// re-announce it.
export async function processOrderCreated(event: OrderCreatedEvent): Promise<StockResultEvent> {
  const existing = await prisma.stockReservation.findUnique({ where: { orderId: event.orderId } });
  if (existing) return toResult(existing);

  // Aggregate per productId first — two line items for the same product
  // need to be checked against their combined quantity, not independently
  // (two quantity:3 requests could each "pass" against stock:5 when
  // combined they need 6).
  const requestedByProductId = new Map<string, number>();
  for (const item of event.items) {
    requestedByProductId.set(item.productId, (requestedByProductId.get(item.productId) ?? 0) + item.quantity);
  }

  try {
    // Interactive transaction, not the array form: `updateMany`'s `stock: {
    // gte }` guard makes the sufficiency check and the decrement one atomic
    // DB operation (closing the read-then-write race a separate pre-check
    // would have), but `updateMany` never throws on zero matched rows — it
    // just returns `{ count: 0 }`. The interactive form lets a thrown error
    // inside the callback roll back every decrement made earlier in it.
    await prisma.$transaction(async (tx) => {
      const shortages: Shortage[] = [];

      for (const [productId, requested] of requestedByProductId) {
        const result = await tx.inventory.updateMany({
          where: { productId, stock: { gte: requested } },
          data: { stock: { decrement: requested } },
        });
        if (result.count === 0) {
          // No stock record, or not enough: re-read inside the same
          // transaction to report what was there.
          const row = await tx.inventory.findUnique({ where: { productId } });
          shortages.push({ productId, requested, available: row?.stock ?? 0 });
        }
      }

      if (shortages.length > 0) throw new ShortageError(shortages);

      // Same transaction: the decrements and the record of them commit
      // together. A concurrent duplicate of this order fails here on the
      // primary key, rolling back its own decrements.
      await tx.stockReservation.create({ data: { orderId: event.orderId, status: "RESERVED" } });
    });
    return { eventType: "reserved", orderId: event.orderId };
  } catch (err) {
    if (isUniqueViolation(err)) return toResult(await loadReservation(event.orderId));
    if (!(err instanceof ShortageError)) throw err;

    try {
      await prisma.stockReservation.create({
        data: { orderId: event.orderId, status: "REJECTED", shortages: err.shortages },
      });
    } catch (createErr) {
      if (isUniqueViolation(createErr)) return toResult(await loadReservation(event.orderId));
      throw createErr;
    }
    return { eventType: "rejected", orderId: event.orderId, shortages: err.shortages };
  }
}

function loadReservation(orderId: string) {
  return prisma.stockReservation.findUniqueOrThrow({ where: { orderId } });
}
