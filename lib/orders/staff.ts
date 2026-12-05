import "server-only";
import { unstable_noStore as noStore } from "next/cache";
import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/server";
import { readPrototypeStaff } from "./db";
import { isPrototypeIdentity, localPrototypeEnvironment } from "./environment";

export const uuidReference = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Permissions = { orders: boolean; activity: boolean };
export type OrderSummary = { id: string; createdAt: string; totalMinor: number; quantity: number };
export type StaffReceipt = Omit<OrderSummary, "quantity"> & {
  lines: { number: number; title: string; variant: string; quantity: number; unitMinor: number; lineMinor: number }[];
};
export type StaffEvent = { id: number; occurredAt: string; action: string; outcome: string; reference: string | null };

export async function staffPrototypeActor() {
  noStore();
  if (!localPrototypeEnvironment(process.env)) return null;
  const profile = await getCurrentProfile();
  if (!profile?.email || !isPrototypeIdentity(profile.id, profile.email) ||
      profile.approval !== "approved" || !["staff", "admin"].includes(profile.role ?? "")) return null;
  return profile.id;
}

export async function staffPrototypePermissions(actor: string) {
  return readPrototypeStaff<Permissions>(actor, "permissions");
}

export async function requireStaffPrototypeActor() {
  const actor = await staffPrototypeActor();
  if (!actor) notFound();
  return actor;
}

export function staffPage(value?: string) {
  return value && /^\d{1,2}$/.test(value) ? Math.min(49, Number(value)) : 0;
}
