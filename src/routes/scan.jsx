import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CheckInPanel } from "@/components/admin/CheckInPanel";
import { Loader } from "@/components/common/Loader";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { adminSignOut } from "@/services/authService";
import { Flower2, LogOut, QrCode } from "lucide-react";

export const Route = createFileRoute("/scan")({
  head: () => ({
    meta: [
      { title: "Entrance Scanner — Wedding" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ScanRoute,
});

/** Entrance page for "scan-admin" staff (full admins may use it too). */
function ScanRoute() {
  const { loading, user, role } = useAdminAuth();
  const navigate = useNavigate();

  if (loading) return <Loader full label="Checking your access…" />;

  if (!user || !role) {
    return (
      <main className="admin-portal flex min-h-screen items-center justify-center px-4 text-center">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-xl">
          <Flower2 className="mx-auto size-9 text-primary" aria-hidden="true" />
          <h1 className="mt-4 font-display text-3xl">Scanner access required</h1>
          <p className="mt-2 text-sm text-muted-foreground">Please sign in with a scanner or administrator account.</p>
          <Link
            to="/admin/login"
            className="mt-6 inline-block rounded-md bg-primary px-6 py-3 text-xs uppercase tracking-[0.25em] text-primary-foreground"
          >
            Go to login
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div className="admin-portal min-h-screen">
      <header className="relative flex min-h-[6.75rem] items-center justify-between gap-3 overflow-hidden border-b border-border bg-card/90 px-4 py-4 sm:px-6">
        <div className="relative z-10 flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary"><QrCode className="size-6" aria-hidden="true" /></span>
          <div>
            <h1 className="font-display text-2xl font-semibold sm:text-3xl">Entrance check-in</h1>
            <p className="text-xs text-muted-foreground">{user.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await adminSignOut();
            navigate({ to: "/admin/login" });
          }}
          className="relative z-10 inline-flex min-h-10 items-center gap-2 rounded-full border border-gold/70 bg-card px-4 text-xs font-semibold uppercase tracking-[0.12em] transition hover:bg-secondary"
        >
          Logout <LogOut className="size-4" aria-hidden="true" />
        </button>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
        <CheckInPanel />
      </main>
    </div>
  );
}
