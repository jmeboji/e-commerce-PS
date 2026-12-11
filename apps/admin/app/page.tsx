import Link from "next/link";
import { requireAdmin } from "@/lib/auth";

export default async function DashboardPage() {
  const admin = await requireAdmin();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Welcome, {admin.name}.</p>
      <ul className="grid gap-4 sm:grid-cols-2">
        <li>
          <Link
            href="/products"
            className="block rounded-lg border border-black/10 p-4 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
          >
            <h2 className="font-medium">Products</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Add, edit and remove products.</p>
          </Link>
        </li>
        <li className="rounded-lg border border-black/10 p-4 dark:border-white/15">
          <h2 className="font-medium">Orders and stock</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Every order and current stock levels. Coming soon.</p>
        </li>
      </ul>
    </div>
  );
}
