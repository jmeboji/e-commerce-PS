import { logOut } from "@/app/actions";
import { getCurrentAdminForDisplay } from "@/lib/auth";

export async function AdminNav() {
  const admin = await getCurrentAdminForDisplay();
  if (!admin) return null;

  return (
    <form action={logOut} className="flex items-center gap-3 text-sm">
      <span>{admin.email}</span>
      <button type="submit" className="hover:underline">
        Log out
      </button>
    </form>
  );
}
