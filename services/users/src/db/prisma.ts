import { PrismaClient } from "../generated/prisma/index.js";

// passwordHash is left out of every query result by default, so it can't
// leak through a response by accident. Code that needs it (checking a
// password at login) opts in per query with omit: { passwordHash: false }.
export const prisma = new PrismaClient({ omit: { user: { passwordHash: true } } });
