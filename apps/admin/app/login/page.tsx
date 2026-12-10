import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { getCurrentAdminForDisplay } from "@/lib/auth";

export default async function LoginPage() {
  if (await getCurrentAdminForDisplay()) redirect("/");

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Admin log in</h1>
      <LoginForm />
    </div>
  );
}
