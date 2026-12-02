import { redirect } from "next/navigation";
import { LogInForm } from "@/components/auth-forms";
import { getCurrentUserForDisplay, safeNextPath } from "@/lib/auth";

export default async function Page({ searchParams }: PageProps<"/login">) {
  const next = safeNextPath((await searchParams).next);
  // An outage shows the form rather than an error page; submitting it
  // then explains that logging in isn't working right now.
  if (await getCurrentUserForDisplay()) redirect(next);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Log in</h1>
      <LogInForm next={next} />
    </div>
  );
}
