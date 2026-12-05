import { notFound } from "next/navigation";
import { StaffPagination, StaffTime, StaffWorkspace } from "@/components/prototype/staff-workspace";
import { readPrototypeStaff } from "@/lib/orders/db";
import { requireStaffPrototypeActor, staffPage, staffPrototypePermissions, type StaffEvent } from "@/lib/orders/staff";

export const dynamic = "force-dynamic";
const labels: Record<string, string> = {
  "orders.list": "Searched test orders",
  "orders.detail": "Opened test receipt",
  "activity.list": "Viewed test activity"
};

export default async function StaffActivity({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const actor = await requireStaffPrototypeActor();
  const permission = await staffPrototypePermissions(actor).catch(() => undefined);
  if (permission === undefined) return <StaffWorkspace title="Test activity"><p>Test activity is temporarily unavailable.</p></StaffWorkspace>;
  if (!permission?.activity) notFound();
  const page = staffPage((await searchParams).page);
  const result = await readPrototypeStaff<{ data: StaffEvent[] }>(actor, "activity.list", undefined, page * 20).catch(() => undefined);
  if (result === null) notFound();
  return <StaffWorkspace title="Test activity">
    {result?.data.length ? <ul className="divide-y divide-ink/15 rounded-lg bg-paper">
      {result.data.slice(0, 20).map(event => <li key={event.id} className="grid gap-1 p-4 text-sm md:grid-cols-4">
        <StaffTime value={event.occurredAt} />
        <span>{labels[event.action]}</span>
        <span>{event.outcome === "allowed" ? "Allowed" : "No match"}</span>
        {event.reference && <span className="break-all">{event.reference}</span>}
      </li>)}
    </ul> : <p role="status">{result ? "No test activity on this page." : "Test activity is temporarily unavailable."}</p>}
    {result && <StaffPagination href="/admin/test-activity" page={page} more={result.data.length > 20} />}
  </StaffWorkspace>;
}
