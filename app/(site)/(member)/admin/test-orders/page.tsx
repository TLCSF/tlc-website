import Link from "next/link";
import { notFound } from "next/navigation";
import { StaffPagination, StaffTime, StaffWorkspace } from "@/components/prototype/staff-workspace";
import { readPrototypeStaff } from "@/lib/orders/db";
import { usd } from "@/lib/orders/rules";
import { requireStaffPrototypeActor, staffPage, staffPrototypePermissions, uuidReference, type OrderSummary } from "@/lib/orders/staff";

export const dynamic = "force-dynamic";

export default async function TestOrders({ searchParams }: { searchParams: Promise<{ reference?: string; page?: string }> }) {
  const actor = await requireStaffPrototypeActor();
  const permission = await staffPrototypePermissions(actor).catch(() => undefined);
  if (permission === undefined) return <StaffWorkspace title="Test orders"><p>Test orders are temporarily unavailable.</p></StaffWorkspace>;
  if (!permission?.orders) notFound();

  const params = await searchParams;
  const reference = typeof params.reference === "string" ? params.reference.trim().slice(0, 37) : "";
  const invalid = Boolean(reference && !uuidReference.test(reference));
  const page = reference ? 0 : staffPage(params.page);
  const result = invalid ? { data: [] } : await readPrototypeStaff<{ data: OrderSummary[] }>(
    actor, "orders.list", reference || undefined, page * 20).catch(() => undefined);
  if (result === null) notFound();
  const rows = result?.data.slice(0, 20) ?? [];
  const message = invalid ? "Enter a full order reference." : !result ? "Test orders are temporarily unavailable." :
    reference ? "No matching receipt." : page ? "No receipts on this page." : "No test orders yet.";

  return <StaffWorkspace title="Test orders">
    <form className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end" action="/admin/test-orders">
      <label className="grid gap-1 text-sm font-medium">Exact order reference
        <input name="reference" defaultValue={reference} maxLength={36}
          className="w-full min-w-0 rounded-md border border-ink/20 bg-paper p-3 sm:w-96" />
      </label>
      <button className="rounded-md bg-ink px-5 py-3 text-paper hover:bg-moss">Find receipt</button>
    </form>
    {rows.length ? <>
      <table className="hidden w-full table-fixed rounded-lg bg-paper text-left text-sm md:table">
        <thead><tr>{["Reference", "Created", "Items", "Recorded total", "Status"].map(label =>
          <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className="border-t border-ink/10">
          <td className="p-3"><ReceiptLink id={row.id} /></td><td className="p-3"><StaffTime value={row.createdAt} /></td>
          <td className="p-3">{row.quantity}</td><td className="p-3">{usd(row.totalMinor)}</td><td className="p-3">Simulated</td>
        </tr>)}</tbody>
      </table>
      <ul className="grid gap-3 md:hidden">{rows.map(row => <li key={row.id} className="rounded-lg bg-paper p-4">
        <ReceiptLink id={row.id} /> <span className="text-sm">· Simulated</span>
        <p className="text-sm"><StaffTime value={row.createdAt} /> · {row.quantity} units</p>
        <p className="font-semibold">{usd(row.totalMinor)}</p>
      </li>)}</ul>
    </> : <p role="status">{message}</p>}
    {!reference && result && <StaffPagination href="/admin/test-orders" page={page} more={result.data.length > 20} />}
  </StaffWorkspace>;
}

function ReceiptLink({ id }: { id: string }) {
  return <Link href={`/admin/test-orders/${id}`} prefetch={false} aria-label={`Open receipt ${id}`}
    className="inline-block py-2 font-semibold underline">{id.slice(0, 8)}</Link>;
}
