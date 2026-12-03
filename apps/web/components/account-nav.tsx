import Link from "next/link";
import { logOut } from "@/app/account/actions";
import { getCurrentUserForDisplay } from "@/lib/auth";

// In the root layout, which no error.tsx covers: a users service outage
// degrades to the logged-out links rather than taking down every page.
export async function AccountNav() {
  const user = await getCurrentUserForDisplay();

  if (!user) {
    return (
      <div className="flex items-center gap-3 text-sm">
        <Link href="/login" className="hover:underline">
          Log in
        </Link>
        <Link href="/signup" className="rounded-md border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/25 dark:hover:bg-white/10">
          Sign up
        </Link>
      </div>
    );
  }

  return (
    <form action={logOut} className="flex items-center gap-3 text-sm">
      <span>Hi, {user.name}</span>
      <Link href="/orders" className="hover:underline">
        Orders
      </Link>
      <button type="submit" className="hover:underline">
        Log out
      </button>
    </form>
  );
}
