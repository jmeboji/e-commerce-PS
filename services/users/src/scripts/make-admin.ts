// Grants (or with --revoke, removes) admin access for an existing account:
//   pnpm make-admin someone@example.com
//   pnpm make-admin someone@example.com --revoke
// The only way to change a role; there's no API for it.
import "dotenv/config";
import { prisma } from "../db/prisma.js";
import { setUserRole } from "../services/users.service.js";

const [email, flag] = process.argv.slice(2);
if (!email || (flag && flag !== "--revoke")) {
  console.error("Usage: pnpm make-admin <email> [--revoke]");
  process.exit(1);
}

// This package compiles to CommonJS, so no top-level await.
async function main() {
  try {
    const user = await setUserRole(email, flag === "--revoke" ? "CUSTOMER" : "ADMIN");
    console.log(`${user.email} is now ${user.role}.`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
