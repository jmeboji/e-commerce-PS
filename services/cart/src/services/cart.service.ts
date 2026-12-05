import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../db/prisma.js";
import { HttpError } from "../middleware/error-handler.js";
import { getProductById } from "../clients/products.client.js";
import type { AddItemInput, MergeCartInput, UpdateItemInput } from "../schemas/cart.schema.js";

export async function getCartWithItems(cartId: string) {
  const cart = await prisma.cart.findUnique({
    where: { id: cartId },
    include: { items: true },
  });
  if (!cart) {
    throw new HttpError(404, `Cart ${cartId} not found`);
  }
  return cart;
}

export async function addItemToCart(cartId: string, input: AddItemInput) {
  const product = await getProductById(input.productId);
  if (!product) {
    throw new HttpError(404, `Product ${input.productId} not found`);
  }

  return prisma.cartItem.upsert({
    where: {
      cartId_productId: {
        cartId,
        productId: input.productId,
      },
    },
    update: {
      quantity: { increment: input.quantity },
    },
    create: {
      cartId,
      productId: input.productId,
      quantity: input.quantity,
      price: product.price,
    },
  });
}

function isRecordNotFound(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025";
}

// Sets an absolute quantity. Only quantity changes: the price snapshot taken
// on add is what orders charges, so products isn't consulted here.
export async function updateItemQuantity(cartId: string, productId: string, input: UpdateItemInput) {
  // Cart first, so an unknown cart and a product missing from a real cart
  // get distinct 404 messages.
  await getCartWithItems(cartId);
  try {
    return await prisma.cartItem.update({
      where: { cartId_productId: { cartId, productId } },
      data: { quantity: input.quantity },
    });
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new HttpError(404, `Product ${productId} is not in cart ${cartId}`);
    }
    throw err;
  }
}

export async function removeItem(cartId: string, productId: string) {
  await getCartWithItems(cartId);
  try {
    await prisma.cartItem.delete({ where: { cartId_productId: { cartId, productId } } });
  } catch (err) {
    if (isRecordNotFound(err)) {
      throw new HttpError(404, `Product ${productId} is not in cart ${cartId}`);
    }
    throw err;
  }
}

// Moves every item of the source cart into the target, then deletes the
// source: how a guest's cart joins their account's cart at login.
// - A product already in the target: quantities add up, and the target's
//   price snapshot is kept (same rule as a repeat add)
// - A product only in the source: moves with the source's price snapshot,
//   the price the shopper saw when adding it
// One transaction, with the source row locked first, so two concurrent
// merges of the same source (a double-submitted login) can't both copy its
// items: the second waits, then finds the source gone and gets a 404.
export async function mergeCarts(targetCartId: string, { sourceCartId }: MergeCartInput) {
  if (sourceCartId === targetCartId) {
    throw new HttpError(400, "Can't merge a cart into itself");
  }
  await getCartWithItems(targetCartId);

  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Cart" WHERE id = ${sourceCartId} FOR UPDATE`;
    if (locked.length === 0) {
      throw new HttpError(404, `Cart ${sourceCartId} not found`);
    }
    const items = await tx.cartItem.findMany({ where: { cartId: sourceCartId } });
    for (const item of items) {
      await tx.cartItem.upsert({
        where: { cartId_productId: { cartId: targetCartId, productId: item.productId } },
        update: { quantity: { increment: item.quantity } },
        create: { cartId: targetCartId, productId: item.productId, quantity: item.quantity, price: item.price },
      });
    }
    // Cascades to the source's items.
    await tx.cart.delete({ where: { id: sourceCartId } });
  });

  return getCartWithItems(targetCartId);
}

export async function clearCart(cartId: string) {
  // Confirm the cart exists first, same 404 pattern as everywhere else —
  // don't let deleteMany silently no-op against a cart that was never real.
  await getCartWithItems(cartId);

  // Deletes CartItem rows only, not the Cart itself — a returning user keeps
  // a valid cartId to add new items to, instead of needing a brand new cart.
  await prisma.cartItem.deleteMany({ where: { cartId } });
}

// Get-or-create: userId is @unique on Cart (one cart per user), so a second
// POST for the same user returns that user's existing cart instead of
// failing. Create-then-catch rather than findUnique-then-create, so two
// concurrent calls can't both pass a "no cart yet" check and race — the
// unique index decides, same as upsert_product_embedding's ON CONFLICT.
export async function createCart(userId: string) {
  try {
    const cart = await prisma.cart.create({
      data: { userId },
      include: { items: true },
    });
    return { cart, created: true };
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") {
      throw err;
    }
    const cart = await prisma.cart.findUniqueOrThrow({
      where: { userId },
      include: { items: true },
    });
    return { cart, created: false };
  }
}
