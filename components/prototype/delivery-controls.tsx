"use client";

import { useState } from "react";
import { progressDelivery } from "@/app/(site)/(member)/admin/test-deliveries/actions";
import type { DeliveryStatus } from "@/lib/delivery/policy";

export function DeliveryControls({ id, destination, status }: { id: string; destination: string; status: DeliveryStatus }) {
  const [attempt,setAttempt] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [completed,setCompleted] = useState(false);
  if (status === "completed") return null;
  const action = status === "failed" ? "retry" : "advance";
  async function submit() {
    const key = attempt || window.crypto.randomUUID();
    setAttempt(key);
    setBusy(true);
    setError("");
    try {
      const result = await progressDelivery(id, key, destination, status, action);
      if (result.error) setError(result.error);
      else setCompleted(true);
    } catch { setError("The simulation could not be recorded. You can retry."); }
    finally { setBusy(false); }
  }
  return <div className="mt-5">
    <button type="button" disabled={busy || completed} onClick={()=>void submit()}
      className="min-h-11 rounded-md bg-ink px-4 py-2 text-paper hover:bg-moss disabled:opacity-60">
      {action === "retry" ? "Retry simulation" : "Advance simulation"}
    </button>
    {error && <p role="alert" className="mt-2">{error}</p>}
  </div>;
}
