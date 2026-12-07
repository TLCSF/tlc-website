import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffPagination, StaffWorkspace } from "@/components/prototype/staff-workspace";
import { deliveryLabels, deliveryOption, type DeliverySummary } from "@/lib/delivery/policy";
import { requireDeliveryReader } from "@/lib/delivery/staff";
import { staffDelivery } from "@/lib/orders/db";
import { staffPage, uuidReference } from "@/lib/orders/staff";
import { usd } from "@/lib/orders/rules";

export const dynamic = "force-dynamic";
const route = "/admin/test-deliveries";

export default async function TestDeliveriesPage({ searchParams }: { searchParams: Promise<{ reference?: string; page?: string }> }) {
  const staff = await requireDeliveryReader();
  const params = await searchParams;
  const reference = typeof params.reference === "string" ? params.reference.trim().slice(0, 37) : "";
  const valid = !reference || uuidReference.test(reference);
  const page = reference ? 0 : staffPage(params.page);
  const rows = staff && valid
    ? await staffDelivery<DeliverySummary[]>(staff.actor, "list", { id: reference || undefined, offset: page * 20 }).catch(()=>undefined)
    : undefined;
  if (rows === null) notFound();
  if (!staff || (valid && !rows)) return <StaffWorkspace title="Test deliveries"><p>Delivery simulation is temporarily unavailable.</p></StaffWorkspace>;
  return <StaffWorkspace title="Test deliveries">
    <form action={route} className="mb-5 flex flex-wrap gap-3">
      <label className="grid max-w-full gap-2">Exact synthetic reference
        <input className="min-h-11 rounded border border-ink/20 bg-paper px-3" name="reference" maxLength={36} defaultValue={reference}/>
      </label>
      <button className="self-end rounded bg-ink px-4 py-3 text-paper">Find delivery</button>
    </form>
    {!valid ? <p role="status">Enter a full synthetic reference.</p> : !rows?.length
      ? <p role="status">{reference ? "No matching test delivery." : "No test deliveries on this page."}</p>
      : <ul className="divide-y divide-ink/15 rounded-lg bg-paper">
        {rows.slice(0,20).map(row=><li key={row.id} className="grid gap-2 p-4 md:grid-cols-4">
          <Link href={route + "/" + row.id} prefetch={false} className="font-semibold underline" aria-label={"Open test delivery " + row.id}>{row.id.slice(0,8)}</Link>
          <span>{deliveryOption(row.destination)?.label}</span><span>{deliveryLabels[row.status]}</span><span>{usd(row.feeMinor)}</span>
        </li>)}
      </ul>}
    {!reference && rows && <StaffPagination href={route} page={page} more={rows.length > 20}/>}
  </StaffWorkspace>;
}
