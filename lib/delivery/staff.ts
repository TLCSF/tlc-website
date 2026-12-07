import "server-only";
import { notFound } from "next/navigation";
import { staffDelivery } from "@/lib/orders/db";
import { staffPrototypeActor } from "@/lib/orders/staff";
import { localDeliveryEnabled } from "./access";

type Permissions = { read: boolean; simulate: boolean };

export async function deliveryStaffPermissions(actor: string) {
  return staffDelivery<Permissions>(actor, "permissions");
}

export async function requireDeliveryReader() {
  if (!localDeliveryEnabled()) notFound();
  const actor = await staffPrototypeActor();
  if (!actor) notFound();
  const permissions = await deliveryStaffPermissions(actor).catch(() => undefined);
  if (permissions === undefined) return null;
  if (!permissions?.read) notFound();
  return { actor, permissions };
}
