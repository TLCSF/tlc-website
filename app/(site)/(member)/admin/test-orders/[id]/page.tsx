import Link from "next/link";
import { notFound } from "next/navigation";
import { ReceiptLines } from "@/components/prototype/receipt-lines";
import { StaffTime, StaffWorkspace } from "@/components/prototype/staff-workspace";
import { readPrototypeStaff } from "@/lib/orders/db";
import { requireStaffPrototypeActor, staffPrototypePermissions, uuidReference, type StaffReceipt } from "@/lib/orders/staff";

export const dynamic = "force-dynamic";

export default async function StaffReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaffPrototypeActor();
  const { id } = await params;
  if (!uuidReference.test(id)) notFound();
  const result = await readPrototypeStaff<{ data: StaffReceipt | null }>(actor, "orders.detail", id).catch(() => undefined);
  if (result === undefined) {
    const permission = await staffPrototypePermissions(actor).catch(() => undefined);
    if (permission && !permission.orders) notFound();
    return <StaffWorkspace title="Test receipt"><p>Test receipts are temporarily unavailable.</p></StaffWorkspace>;
  }
  if (!result?.data) notFound();
  const order = result.data;
  return <StaffWorkspace title="Test receipt">
    <p className="break-all text-sm">Reference {order.id}</p>
    <p className="mb-5 text-sm">Simulated · <StaffTime value={order.createdAt} /></p>
    <ReceiptLines totalMinor={order.totalMinor} lines={order.lines.map(line => ({
      key: String(line.number), title: line.title, label: line.variant, quantity: line.quantity, unitMinor: line.unitMinor
    }))} />
    <Link href="/admin/test-orders" prefetch={false} className="mt-5 inline-block underline">Return to test orders</Link>
  </StaffWorkspace>;
}
