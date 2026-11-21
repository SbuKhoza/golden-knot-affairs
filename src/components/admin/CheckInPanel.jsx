import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, Loader } from "@/components/common/Loader";
import { Modal } from "@/components/common/Modal";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import {
  approveGuest,
  isGuestApproved,
  revertAllApprovals,
  revertApproval,
  sortGuestsAlphabetically,
  subscribeToGuests,
} from "@/services/guestService";
import { announceWelcome } from "@/services/welcomeService";
import { guestIdFromQr } from "@/utils/guestQr";
import { friendlyError } from "@/utils/format";
import { CircleCheck, CircleX, DoorOpen } from "lucide-react";

const FILTERS = [
  ["all", "All"],
  ["waiting", "Not yet approved"],
  ["approved", "Approved"],
];

function fullName(g) {
  return [g.firstName, g.surname].filter(Boolean).join(" ");
}

function timeOf(value) {
  const date = value?.toDate ? value.toDate() : value instanceof Date ? value : null;
  return date ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
}

/**
 * Entrance check-in: scan a guest's QR or tap Approve in the list.
 * Read-only apart from approving — it never edits or creates guests.
 */
export function CheckInPanel() {
  // Only full admins may revert approvals; scan-admins never see those buttons.
  const { isAdmin } = useAdminAuth();
  const [guests, setGuests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("scan");

  useEffect(
    () =>
      subscribeToGuests(
        (data) => {
          setGuests(sortGuestsAlphabetically(data));
          setLoading(false);
        },
        () => {
          setLoadError("We couldn't load the guest list right now.");
          setLoading(false);
        },
      ),
    [],
  );

  const approvedCount = guests.filter(isGuestApproved).length;

  // Every new approval (scan or button) goes to the secondary welcome screen too.
  function handleApproved(guest) {
    announceWelcome(guest);
  }

  if (loading) return <Loader label="Loading guests…" />;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid w-full grid-cols-2 rounded-full border border-border bg-card p-1 shadow-sm sm:inline-grid sm:w-auto">
          {[
            ["scan", "Scan QR"],
            ["list", "Guest list"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              aria-pressed={tab === key}
              className={`rounded-full px-5 py-3 text-xs font-semibold uppercase tracking-[0.12em] transition sm:py-2 ${
                tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-center text-sm text-muted-foreground sm:text-right">
          <span className="font-display text-xl text-foreground">{approvedCount}</span> of {guests.length} invitations approved
        </p>
      </div>

      <p className="text-center text-xs text-muted-foreground sm:text-right">
        <a href="/display" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-primary">
          Open the guest welcome screen ↗
        </a>{" "}
        on the TV or second monitor.
      </p>

      {loadError ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {loadError}
        </p>
      ) : null}

      {tab === "scan" ? (
        <Scanner onResult={handleApproved} />
      ) : (
        <GuestList guests={guests} onApproved={handleApproved} canRevert={isAdmin} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Scanner                                                             */
/* ------------------------------------------------------------------ */

function Scanner({ onResult }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const busyRef = useRef(false);
  const resultRef = useRef(null);
  const lastScanRef = useRef({ id: "", at: 0 });
  const [running, setRunning] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [result, setResult] = useState(null);

  const updateResult = useCallback((nextResult) => {
    resultRef.current = nextResult;
    setResult(nextResult);
  }, []);

  const stop = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      /* already stopped */
    }
    controlsRef.current = null;
    setRunning(false);
  }, []);

  useEffect(() => stop, [stop]);

  const handleScan = useCallback(
    async (text) => {
      const id = guestIdFromQr(text);
      const now = Date.now();
      // Ignore the same code being re-read by the camera for a few seconds.
      if (id && lastScanRef.current.id === id && now - lastScanRef.current.at < 4000) return;
      if (busyRef.current || resultRef.current) return;
      busyRef.current = true;
      lastScanRef.current = { id: id || String(text), at: now };

      try {
        if (!id) {
          updateResult({ kind: "invalid" });
          return;
        }
        const outcome = await approveGuest(id, "qr");
        if (!outcome) {
          updateResult({ kind: "unknown" });
          return;
        }
        updateResult({ kind: outcome.alreadyApproved ? "already" : "approved", guest: outcome.guest });
        if (!outcome.alreadyApproved) onResult?.(outcome.guest);
        if (navigator.vibrate) navigator.vibrate(outcome.alreadyApproved ? [80, 60, 80] : 120);
      } catch (err) {
        updateResult({ kind: "error", message: friendlyError(err, "We couldn't check that code. Please try again.") });
      } finally {
        busyRef.current = false;
      }
    },
    [onResult, updateResult],
  );

  async function start() {
    setCameraError("");
    updateResult(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("unsupported");
      }
      // Loaded on demand: the camera library only exists in the browser.
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      controlsRef.current = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } } },
        videoRef.current,
        (scan) => {
          if (scan) handleScan(scan.getText());
        },
      );
      setRunning(true);
    } catch (err) {
      const denied = err?.name === "NotAllowedError" || err?.name === "SecurityError";
      setCameraError(
        denied
          ? "Camera access was blocked. Allow camera permission for this site in your browser settings, then try again."
          : "We couldn't start the camera. Make sure this page is opened over https and that no other app is using the camera.",
      );
    }
  }

  return (
    <section className="space-y-5">
      <div className="overflow-hidden rounded-3xl border border-border bg-foreground shadow-xl">
        <div className="relative mx-auto aspect-square w-full max-w-md">
          <video ref={videoRef} muted playsInline className={`size-full object-cover ${running ? "" : "invisible"}`} />
          {running ? (
            <div aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-gold/80" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-background/75">
              Camera is off
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-3">
        {running ? (
          <button
            type="button"
            onClick={stop}
            className="min-h-12 rounded-full border border-border bg-card px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] transition hover:bg-secondary"
          >
            Stop camera
          </button>
        ) : (
          <button
            type="button"
            onClick={start}
            className="min-h-12 rounded-full bg-primary px-8 py-3.5 text-xs font-semibold uppercase tracking-[0.12em] text-primary-foreground shadow-md transition hover:brightness-105"
          >
            Start scanning
          </button>
        )}
      </div>

      {cameraError ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {cameraError}
        </p>
      ) : null}

      {!result ? (
        <p className="text-center text-sm text-muted-foreground">
          Point the camera at a guest’s entry QR. Valid guests are approved automatically.
        </p>
      ) : null}
      <CheckInResultDialog
        result={result}
        onNext={() => updateResult(null)}
        onClose={() => updateResult(null)}
      />
    </section>
  );
}

function CheckInResultDialog({ result, onNext, onClose }) {
  if (!result) return null;
  const tones = {
    approved: ["bg-primary/10 text-primary", "Guest accepted", "The guest has been approved for entry."],
    already: ["bg-gold/20 text-foreground", "Already accepted", "This guest was approved earlier."],
    unknown: ["bg-destructive/10 text-destructive", "Guest not found", "This code does not match a guest invitation."],
    invalid: ["bg-destructive/10 text-destructive", "Guest not accepted", "This QR code is not a wedding entry pass."],
    error: ["bg-destructive/10 text-destructive", "Guest not accepted", result.message || "We couldn't check this guest."],
  };
  const [tone, title, description] = tones[result.kind] || tones.error;
  const guest = result.guest;
  const accepted = result.kind === "approved" || result.kind === "already";
  const Icon = accepted ? CircleCheck : CircleX;

  return (
    <Modal open={Boolean(result)} onClose={onClose} title="Guest check-in">
      <div role="status" aria-live="assertive" className="text-center">
        <span className={`mx-auto flex size-16 items-center justify-center rounded-full ${tone}`}>
          <Icon className="size-9" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">{title}</p>
        {guest ? (
          <>
            <p className="mt-2 break-words font-display text-3xl text-foreground">{fullName(guest)}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {guest.numberOfSeats ?? 1} seat{(guest.numberOfSeats ?? 1) > 1 ? "s" : ""}
              {guest.tableNumber ? ` · Table ${guest.tableNumber}` : ""}
              {guest.rsvpStatus ? ` · RSVP ${guest.rsvpStatus}` : ""}
            </p>
            {result.kind === "already" && timeOf(guest.approvedAt || guest.checkedInAt) ? (
              <p className="mt-2 text-sm text-muted-foreground">First approved at {timeOf(guest.approvedAt || guest.checkedInAt)}</p>
            ) : null}
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        )}
        <div className="mt-7 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={onNext}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-md transition hover:brightness-105"
          >
            <DoorOpen className="size-4" aria-hidden="true" />
            Accept the next guest
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-secondary"
          >
            <X className="size-4" aria-hidden="true" />
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Guest list (read-only + Approve)                                    */
/* ------------------------------------------------------------------ */

function GuestList({ guests, onApproved, canRevert = false }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");
  const [approvalResult, setApprovalResult] = useState(null);
  const [reverting, setReverting] = useState(null); // a guest, "all", or null
  const [revertBusy, setRevertBusy] = useState(false);
  const approvedTotal = guests.filter(isGuestApproved).length;

  const visible = useMemo(() => {
    let list = sortGuestsAlphabetically(guests);
    if (filter === "approved") list = list.filter(isGuestApproved);
    if (filter === "waiting") list = list.filter((g) => !isGuestApproved(g));
    const q = search.trim().toLowerCase();
    if (q) list = list.filter((g) => `${g.firstName} ${g.surname} ${g.tableNumber || ""}`.toLowerCase().includes(q));
    return list;
  }, [guests, filter, search]);

  async function handleApprove(guest) {
    setError("");
    setApprovalResult(null);
    setPendingId(guest.id);
    try {
      const outcome = await approveGuest(guest.id, "manual");
      if (!outcome) {
        setApprovalResult({ kind: "unknown" });
        return;
      }
      setApprovalResult({ kind: outcome.alreadyApproved ? "already" : "approved", guest: outcome.guest });
      if (!outcome.alreadyApproved) onApproved?.(outcome.guest);
    } catch (err) {
      const message = friendlyError(err, "We couldn't approve that guest. Please try again.");
      setError(message);
      setApprovalResult({ kind: "error", message });
    } finally {
      setPendingId("");
    }
  }

  async function confirmRevert() {
    if (!reverting || !canRevert) return;
    setError("");
    setRevertBusy(true);
    try {
      if (reverting === "all") await revertAllApprovals();
      else await revertApproval(reverting.id);
      setReverting(null);
    } catch (err) {
      setError(friendlyError(err, "We couldn't revert that approval. Please try again."));
      setReverting(null);
    } finally {
      setRevertBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="space-y-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name or table…"
          aria-label="Search guests"
          className="h-14 w-full rounded-xl border border-input bg-background px-4 text-base outline-none focus:ring-2 focus:ring-ring/40 sm:h-12"
        />
        <div className="grid grid-cols-3 gap-2">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`h-11 rounded-md border px-2 text-center text-xs leading-tight transition ${
                filter === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {canRevert && approvedTotal > 0 ? (
          <button
            type="button"
            onClick={() => setReverting("all")}
            className="h-11 w-full rounded-md border border-destructive/40 px-4 text-xs uppercase tracking-[0.2em] text-destructive transition hover:bg-destructive/10 sm:w-auto"
          >
            Revert all approvals ({approvedTotal})
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState title="No guests found" description="Try a different search or filter." />
      ) : (
        <>
          {/* Phones: one card per guest */}
          <ul className="space-y-3 md:hidden">
            {visible.map((g) => {
              const approved = isGuestApproved(g);
              const needs = [g.dietaryRequirements, g.specialRequirements].filter(Boolean).join(" · ");
              const seats = g.numberOfSeats ?? 1;
              return (
              <li key={g.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-words font-display text-lg leading-snug">{fullName(g)}</p>
                    {approved ? (
                      <span className="shrink-0 rounded-full bg-primary/15 px-3 py-1 text-xs text-primary">
                        ✓ {timeOf(g.approvedAt || g.checkedInAt) || "Approved"}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {seats} seat{seats > 1 ? "s" : ""}
                    {g.tableNumber ? ` · Table ${g.tableNumber}` : ""}
                    {` · RSVP ${g.rsvpStatus || "pending"}`}
                  </p>
                  {needs ? <p className="mt-1 break-words text-sm text-muted-foreground">{needs}</p> : null}
                  {!approved ? (
                    <button
                      type="button"
                      onClick={() => handleApprove(g)}
                      disabled={pendingId === g.id}
                      className="mt-4 h-12 w-full rounded-md bg-primary text-xs uppercase tracking-[0.2em] text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
                    >
                      {pendingId === g.id ? "Approving…" : "Approve"}
                    </button>
                  ) : canRevert ? (
                    <button
                      type="button"
                      onClick={() => setReverting(g)}
                      className="mt-4 h-12 w-full rounded-md border border-destructive/40 text-xs uppercase tracking-[0.2em] text-destructive transition hover:bg-destructive/10"
                    >
                      Revert approval
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {/* Tablets and desktop: table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-border bg-card shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-blush/30 text-xs uppercase tracking-[0.15em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Guest</th>
                  <th className="px-4 py-3 font-medium">Seats</th>
                  <th className="px-4 py-3 font-medium">Table</th>
                  <th className="px-4 py-3 font-medium">RSVP</th>
                  <th className="px-4 py-3 font-medium">Diet / needs</th>
                  <th className="px-4 py-3 text-right font-medium">Approved</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((g) => {
                  const approved = isGuestApproved(g);
                  const needs = [g.dietaryRequirements, g.specialRequirements].filter(Boolean).join(" · ");
                  return (
                    <tr key={g.id} className="border-b border-border/60 transition-colors last:border-0 hover:bg-secondary/40">
                      <td className="px-4 py-3 font-medium">{fullName(g)}</td>
                      <td className="px-4 py-3">{g.numberOfSeats ?? 1}</td>
                      <td className="px-4 py-3">{g.tableNumber || "—"}</td>
                      <td className="px-4 py-3 capitalize">{g.rsvpStatus || "pending"}</td>
                      <td className="max-w-[14rem] px-4 py-3 text-muted-foreground">{needs || "—"}</td>
                      <td className="px-4 py-3 text-right">
                        {approved ? (
                          <span className="inline-flex items-center gap-3">
                            <span className="inline-flex items-center gap-2 text-primary">
                              <span aria-hidden="true">✓</span>
                              <span>{timeOf(g.approvedAt || g.checkedInAt) || "Approved"}</span>
                            </span>
                            {canRevert ? (
                              <button
                                type="button"
                                onClick={() => setReverting(g)}
                                className="rounded-md border border-destructive/40 px-3 py-1.5 text-xs text-destructive transition hover:bg-destructive/10"
                              >
                                Revert
                              </button>
                            ) : null}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleApprove(g)}
                            disabled={pendingId === g.id}
                            className="rounded-md bg-primary px-4 py-2 text-xs uppercase tracking-[0.2em] text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
                          >
                            {pendingId === g.id ? "Approving…" : "Approve"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={Boolean(reverting) && canRevert}
        onClose={() => (revertBusy ? undefined : setReverting(null))}
        title={reverting === "all" ? "Revert all approvals" : "Revert approval"}
      >
        <p className="text-sm text-muted-foreground">
          {reverting === "all"
            ? `Mark all ${approvedTotal} approved guests as not yet approved? Everyone will need to be scanned or approved again.`
            : `Mark ${reverting?.firstName ?? ""} ${reverting?.surname ?? ""} as not yet approved? They will need to be scanned or approved again.`}
        </p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setReverting(null)}
            disabled={revertBusy}
            className="h-12 rounded-md border border-border px-6 text-xs uppercase tracking-[0.2em] transition hover:bg-secondary disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmRevert}
            disabled={revertBusy}
            className="h-12 rounded-md bg-destructive px-6 text-xs uppercase tracking-[0.2em] text-white transition hover:bg-destructive/90 disabled:opacity-60"
          >
            {revertBusy ? "Reverting…" : "Revert"}
          </button>
        </div>
      </Modal>
      <CheckInResultDialog
        result={approvalResult}
        onNext={() => setApprovalResult(null)}
        onClose={() => setApprovalResult(null)}
      />
    </section>
  );
}
