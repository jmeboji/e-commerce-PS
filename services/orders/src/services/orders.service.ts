import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../db/prisma.js";
import { HttpError } from "../middleware/error-handler.js";
import { getCartById, clearCart } from "../clients/cart.client.js";
import { publishOrderCreated } from "../clients/sns.client.js";
import type {
  CreateOrderInput,
  ListAllOrdersQuery,
  OrderStatus,
  ShipOrderInput,
  StockResultEvent,
} from "../schemas/order.schema.js";

export async function createOrder(input: CreateOrderInput) {
  const cart = await getCartById(input.cartId);
  if (!cart) {
    throw new HttpError(404, `Cart ${input.cartId} not found`);
  }
  if (cart.items.length === 0) {
    throw new HttpError(400, "Cart is empty");
  }

  const total = cart.items.reduce(
    (sum, item) => sum.plus(new Prisma.Decimal(item.price).times(item.quantity)),
    new Prisma.Decimal(0),
  );

  const order = await prisma.order.create({
    data: {
      userId: input.userId,
      total,
      items: {
        create: cart.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          price: item.price,
        })),
      },
    },
    include: { items: true },
  });

  await publishOrderCreated({
    orderId: order.id,
    userId: order.userId,
    total: order.total.toString(),
    items: order.items.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      price: item.price.toString(),
    })),
  });

  try {
    await clearCart(input.cartId);
  } catch (err) {
    console.error(`Failed to clear cart ${input.cartId} after order ${order.id}:`, err);
    // Order already committed — don't fail the request over a cart-clear
    // failure. Known gap: if this fails, the cart isn't cleared, so a repeat
    // checkout against it would currently succeed again rather than hitting
    // the empty-cart 400 below.
  }

  return order;
}

// Newest first. No pagination yet; fine at one shopper's order volume.
export function listOrdersForUser(userId: string) {
  return prisma.order.findMany({
    where: { userId },
    include: { items: true },
    orderBy: { createdAt: "desc" },
  });
}

// Every order, newest first, for the admin app. Ties on createdAt are
// broken by id so paging never skips or repeats an order. nextCursor is
// null on the last page.
export async function listAllOrders({ limit, cursor }: ListAllOrdersQuery) {
  const orders = await prisma.order.findMany({
    include: { items: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const hasMore = orders.length > limit;
  const page = hasMore ? orders.slice(0, limit) : orders;
  return { orders: page, nextCursor: hasMore ? page[page.length - 1].id : null };
}

export async function getOrder(id: string) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: true },
  });
  if (!order) {
    throw new HttpError(404, `Order ${id} not found`);
  }
  return order;
}

// Records inventory's answer (ECOM-32): PENDING -> CONFIRMED, or
// PENDING -> REJECTED with the shortages. Only a PENDING order changes, so
// a duplicate or replayed answer is a no-op. Returns false when there's no
// such order (it can't ever be applied, so the caller drops the message).
export async function applyStockResult(event: StockResultEvent): Promise<boolean> {
  const data =
    event.eventType === "reserved"
      ? { status: "CONFIRMED" }
      : { status: "REJECTED", shortages: event.shortages };
  const { count } = await prisma.order.updateMany({ where: { id: event.orderId, status: "PENDING" }, data });
  if (count > 0) return true;
  return (await prisma.order.count({ where: { id: event.orderId } })) > 0;
}

// Moves an order on one step, only from the status it must be in: a
// conditional update, so two admins clicking at once can't both apply it.
// 404 for no such order; 409 (with the current status) when it's in any
// other status, including already past this step.
async function advance(id: string, from: OrderStatus, data: Prisma.OrderUpdateManyMutationInput & { status: OrderStatus }) {
  const { count } = await prisma.order.updateMany({ where: { id, status: from }, data });
  const order = await getOrder(id);
  if (count === 0) {
    throw new HttpError(409, `Order ${id} is ${order.status}; only a ${from} order can become ${data.status}`);
  }
  return order;
}

// ECOM-36: an admin sends a CONFIRMED order (stock reserved).
export function shipOrder(id: string, { carrier, trackingNumber }: ShipOrderInput) {
  return advance(id, "CONFIRMED", { status: "SHIPPED", carrier, trackingNumber, shippedAt: new Date() });
}

// ECOM-36: an admin records that a SHIPPED order arrived.
export function deliverOrder(id: string) {
  return advance(id, "SHIPPED", { status: "DELIVERED", deliveredAt: new Date() });
}
