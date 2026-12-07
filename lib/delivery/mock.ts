import "server-only";
import type { DeliveryStatus } from "./policy";

export function mockProgress(destination: string, status: DeliveryStatus, action: "advance" | "retry"): DeliveryStatus | null {
  if (action === "advance" && status === "queued") return destination === "demo-retry" ? "failed" : "in_progress";
  if (action === "retry" && status === "failed") return "in_progress";
  if (action === "advance" && status === "in_progress") return "completed";
  return null;
}
