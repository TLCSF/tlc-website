export const deliveryPolicy = "fictional-v1";
export const deliveryFeeMinor = 300;
export const destinations = [
  { id: "demo-a", label: "Demo Zone A", available: true },
  { id: "demo-retry", label: "Demo Retry Scenario", available: true },
  { id: "demo-closed", label: "Demo Unavailable Zone", available: false }
] as const;

export type DeliveryStatus = "queued" | "in_progress" | "failed" | "completed";
export const deliveryLabels: Record<DeliveryStatus, string> = {
  queued: "Queued for simulation",
  in_progress: "Simulation in progress",
  failed: "Simulation failed",
  completed: "Simulation complete"
};

export function deliveryOption(value: unknown) {
  const destination = destinations.find(item => item.id === value);
  if (!destination?.available) return null;
  return { destination: destination.id, label: destination.label, feeMinor: deliveryFeeMinor, policy: deliveryPolicy };
}

export type DeliverySummary = { id: string; destination: string; status: DeliveryStatus; feeMinor: number; policy: string };
export type DeliveryDetail = DeliverySummary & { events: { status: DeliveryStatus; createdAt: string }[] };
