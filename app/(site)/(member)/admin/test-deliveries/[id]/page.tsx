import Link from "next/link";
import { notFound } from "next/navigation";
import { DeliveryControls } from "@/components/prototype/delivery-controls";
import { StaffTime, StaffWorkspace } from "@/components/prototype/staff-workspace";
import { deliveryLabels, deliveryOption, type DeliveryDetail } from "@/lib/delivery/policy";
import { requireDeliveryReader } from "@/lib/delivery/staff";
import { staffDelivery } from "@/lib/orders/db";
import { uuidReference } from "@/lib/orders/staff";
import { usd } from "@/lib/orders/rules";

export const dynamic = "force-dynamic";
export default async function TestDeliveryPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireDeliveryReader();
  const { id } = await params;
  if (!uuidReference.test(id)) notFound();
  const result = staff ? await staffDelivery<{ data: DeliveryDetail | null }>(staff.actor, "detail", { id }).catch(()=>undefined) : undefined;
  if (result === undefined) return <StaffWorkspace title="Test delivery"><p>Delivery simulation is temporarily unavailable.</p></StaffWorkspace>;
  if (!result?.data) notFound();
  const row = result.data;
  return <StaffWorkspace title="Test delivery">
    <p className="break-all">Reference {row.id}</p>
    <p>{deliveryOption(row.destination)?.label} · Simulated fee {usd(row.feeMinor)}</p>
    <p className="mt-3 font-semibold" role="status">{deliveryLabels[row.status]}</p>
    <ol aria-label="Simulation events" className="my-4 divide-y divide-ink/15 rounded-lg bg-paper">
      {row.events.map((event,index)=><li key={index} className="grid gap-2 p-4 sm:grid-cols-2">
        <StaffTime value={event.createdAt}/><span>{deliveryLabels[event.status]}</span>
      </li>)}
    </ol>
    {staff?.permissions.simulate && <DeliveryControls key={row.status} id={id} destination={row.destination} status={row.status}/>}
    <Link href="/admin/test-deliveries" prefetch={false} className="mt-5 inline-block underline">Return to test deliveries</Link>
  </StaffWorkspace>;
}
