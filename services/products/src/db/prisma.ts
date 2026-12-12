import { PrismaClient } from "../generated/prisma/index.js";

// stock is a deprecated column (ECOM-30: inventory owns stock). It's kept
// only until scripts/backfill-stock.ts has copied it into inventory, and is
// left out of every query result so nothing reads it by accident.
export const prisma = new PrismaClient({ omit: { product: { stock: true } } });
