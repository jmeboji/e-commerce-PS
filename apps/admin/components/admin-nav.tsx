import Link from "next/link";
import { logOut } from "@/app/actions";
import { getCurrentAdminForDisplay } from "@/lib/auth";

export async function AdminNav() {
  const admin = await getCurrentAdminForDisplay();
  if (!admin) return null;

  return (
    <form action={logOut} className="flex items-center gap-4 text-sm">
      <Link href="/products" className="hover:underline">
        Products
      </Link>
      <Link href="/orders" className="hover:underline">
        Orders
      </Link>
      <Link href="/stock" className="hover:underline">
        Stock
      </Link>
      <span className="text-zinc-500">{admin.email}</span>
      <button type="submit" className="hover:underline">
        Log out
      </button>
    </form>
  );
}
