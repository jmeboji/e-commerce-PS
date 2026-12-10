import { Prisma, type Role } from "../generated/prisma/index.js";
import { prisma } from "../db/prisma.js";
import { hashPassword } from "../lib/password.js";
import { HttpError } from "../middleware/error-handler.js";
import type { CreateUserInput, UpdateUserInput } from "../schemas/user.schema.js";

export function listUsers() {
  return prisma.user.findMany();
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) {
    throw new HttpError(404, `User ${id} not found`);
  }
  return user;
}

// email is @unique: map the constraint violation to a 409 instead of a 500.
// Catching it rather than checking first means two concurrent sign-ups with
// the same email can't both pass a check; the unique index decides.
function rethrowDuplicateEmail(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    throw new HttpError(409, "A user with this email already exists");
  }
  throw err;
}

export async function createUser({ password, ...input }: CreateUserInput) {
  const passwordHash = await hashPassword(password);
  try {
    return await prisma.user.create({ data: { ...input, passwordHash } });
  } catch (err) {
    rethrowDuplicateEmail(err);
  }
}

export async function updateUser(id: string, input: UpdateUserInput) {
  await getUser(id);
  try {
    return await prisma.user.update({ where: { id }, data: input });
  } catch (err) {
    rethrowDuplicateEmail(err);
  }
}

export async function deleteUser(id: string) {
  await getUser(id);
  await prisma.user.delete({ where: { id } });
}

// Deliberately not exposed over HTTP: roles change only through
// scripts/make-admin.ts, run by someone with access to the database.
export async function setUserRole(email: string, role: Role) {
  try {
    return await prisma.user.update({ where: { email: email.trim().toLowerCase() }, data: { role } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
      throw new HttpError(404, `No user with email ${email}`);
    }
    throw err;
  }
}
