import { getUser } from "@/lib/api/users";

export interface Customer {
  label: string;
  email?: string;
}

// Orders record only a userId: a guest id ("guest-...") or an account id.
// This turns a page of them into something readable, looking each account
// up once. The orders page still works if the users service doesn't answer.
export async function describeCustomers(userIds: string[]): Promise<Map<string, Customer>> {
  const unique = [...new Set(userIds)];
  const entries = await Promise.all(
    unique.map(async (id): Promise<[string, Customer]> => {
      if (id.startsWith("guest-")) return [id, { label: "Guest" }];
      try {
        const user = await getUser(id);
        return [id, user ? { label: user.name, email: user.email } : { label: "Deleted account" }];
      } catch (err) {
        console.error(`Couldn't look up customer ${id}:`, err);
        return [id, { label: "Account (details unavailable)" }];
      }
    }),
  );
  return new Map(entries);
}
