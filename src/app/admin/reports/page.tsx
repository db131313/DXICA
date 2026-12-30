import { desc } from "drizzle-orm";
import { boot } from "@/server/boot";
import { requireDb } from "@/server/db/holder";
import { reports } from "@/server/db/schema";
import { env, isProduction } from "@/server/env";
import { getSessionUser } from "@/server/owner";

export const dynamic = "force-dynamic";

export default async function ReportsAdminPage() {
  await boot();
  const user = await getSessionUser();
  const adminEmail = env().ADMIN_EMAIL ?? (isProduction() ? undefined : "admin@localhost");
  if (!adminEmail || !user || user.email !== adminEmail) {
    return <main className="p-8">Not found</main>;
  }
  const rows = await requireDb().select().from(reports).orderBy(desc(reports.createdAt));
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 text-sm">
      <h1 className="text-2xl">Reports</h1>
      <ul className="mt-6 grid gap-3">
        {rows.map((row) => (
          <li key={row.id} className="border border-[var(--line)] p-3">
            <p>{row.pageUrl}</p>
            <p className="text-[var(--muted)]">{row.reason}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
