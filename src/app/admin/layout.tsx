import type { ReactNode } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { resolveSessionToken, SESSION_COOKIE } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Admin Console",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Server-side admin gate in addition to the request proxy middleware, so an
 * admin route can never render its shell for a normal user even if a proxy
 * matcher is bypassed.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const identity = await resolveSessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  if (!identity) redirect("/signin?next=/admin");
  if (!identity.isAdmin) redirect("/dashboard?access=admin_required");

  return <div className="min-h-screen bg-[var(--bg-void)] text-[var(--text-primary)]">{children}</div>;
}
