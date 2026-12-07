"use server";

import { revalidatePath } from "next/cache";
import { localDeliveryEnabled } from "@/lib/delivery/access";
import { mockProgress } from "@/lib/delivery/mock";
import { deliveryOption, type DeliveryStatus } from "@/lib/delivery/policy";
import { staffDelivery } from "@/lib/orders/db";
import { staffPrototypeActor, uuidReference } from "@/lib/orders/staff";

export async function progressDelivery(id: string, attempt: string, destination: string,
  expected: DeliveryStatus, action: "advance" | "retry") {
  if (!localDeliveryEnabled()) return { error: "Delivery simulation unavailable." };
  const actor = await staffPrototypeActor();
  if (!actor || typeof id !== "string" || !uuidReference.test(id) ||
    typeof attempt !== "string" || !uuidReference.test(attempt) || !deliveryOption(destination) ||
    (action !== "advance" && action !== "retry")) return { error: "Delivery simulation unavailable." };
  const next = mockProgress(destination, expected, action);
  if (!next) return { error: "This simulation cannot be advanced." };
  try {
    const result = await staffDelivery<{ status: DeliveryStatus }>(actor, action, { id, attempt, expected, next });
    if (!result) return { error: "This simulation changed or access is unavailable. Refresh and try again." };
    revalidatePath("/admin/test-deliveries/" + id);
    return { status: result.status };
  } catch {
    return { error: "The simulation could not be recorded. You can retry." };
  }
}
