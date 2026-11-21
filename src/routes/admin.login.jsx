import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { staffSignIn } from "@/services/authService";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { friendlyError } from "@/utils/format";
import { Flower2, LockKeyhole, Mail } from "lucide-react";
import floralSpray from "@/assets/admin-floral-spray.png";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [
      { title: "Admin Login — Wedding Dashboard" },
      { name: "description", content: "Administrator sign in for the wedding invitation dashboard." },
      { property: "og:title", content: "Admin Login" },
      { property: "og:description", content: "Administrator sign in for the wedding invitation dashboard." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminLogin,
});

function AdminLogin() {
  const navigate = useNavigate();
  const { user, role } = useAdminAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user && role) navigate({ to: role === "scan-admin" ? "/scan" : "/admin/dashboard" });
  }, [user, role, navigate]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { role: signedInRole } = await staffSignIn(email, password);
      navigate({ to: signedInRole === "scan-admin" ? "/scan" : "/admin/dashboard" });
    } catch (err) {
      setError(
        err?.code === "not-admin"
          ? "That account doesn't have admin or scanner access."
          : friendlyError(err, "We couldn't sign you in. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-portal relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <img
        src={floralSpray}
        alt=""
        loading="lazy"
        width={1024}
        height={1024}
        className="pointer-events-none absolute -bottom-32 -right-24 w-[min(85vw,44rem)] select-none opacity-35"
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md rounded-3xl border border-border bg-card/90 p-7 shadow-2xl backdrop-blur sm:p-10"
        noValidate
      >
        <div className="text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-full border border-gold/50 bg-blush/50 text-primary shadow-sm">
            <Flower2 className="size-8" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.3em] text-primary">Wedding Invitation Admin</p>
          <h1 className="mt-2 font-display text-4xl font-semibold text-foreground">Welcome back</h1>
          <p className="mt-2 text-sm text-muted-foreground">Sign in to continue to the wedding portal.</p>
        </div>
        <div className="mt-8 space-y-5">
          <div>
            <label htmlFor="email" className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Email
            </label>
            <span className="relative block">
              <Mail className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-primary" aria-hidden="true" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 w-full rounded-xl border border-input bg-background pl-11 pr-4 outline-none transition focus:ring-2 focus:ring-ring/40"
                required
              />
            </span>
          </div>
          <div>
            <label htmlFor="password" className="mb-2 block text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Password
            </label>
            <span className="relative block">
              <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-primary" aria-hidden="true" />
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-12 w-full rounded-xl border border-input bg-background pl-11 pr-4 outline-none transition focus:ring-2 focus:ring-ring/40"
                required
              />
            </span>
          </div>
        </div>
        {error ? (
          <p role="alert" className="mt-5 rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="mt-6 min-h-12 w-full rounded-full bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-md transition hover:brightness-105 disabled:opacity-60"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">
          Admin accounts are created in the Firebase console — see FIREBASE_SETUP.md.
        </p>
      </form>
    </main>
  );
}
