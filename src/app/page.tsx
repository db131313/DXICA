import Link from "next/link";
import { redirect } from "next/navigation";
import { StartForm } from "@/components/start/StartForm";
import { boot } from "@/server/boot";
import { latestDraftFor } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";

export const dynamic = "force-dynamic";

export default async function StartPage() {
  await boot();
  const owner = await getOwner();
  if (owner) {
    const draft = await latestDraftFor(owner);
    if (draft) redirect(`/p/${draft.id}`);
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center px-6">
      <Link href="/sign-in" className="absolute right-6 top-6 text-sm text-[var(--muted)]">
        Sign in
      </Link>
      <StartForm />
      <p className="mt-6 max-w-md text-center text-sm text-[var(--muted)]">
        Turns public results into a page you can style.
      </p>
    </main>
  );
}
