import Link from "next/link";
import { PrototypeFrame } from "@/components/prototype/frame";
import { requirePrototypeMember } from "@/lib/orders/access";
import { getOrders } from "@/lib/orders/db";
import { usd } from "@/lib/orders/rules";

export const dynamic = "force-dynamic";
export default async function TestOrdersPage() {
  const member=await requirePrototypeMember();
  const orders=await getOrders(member);
  return <PrototypeFrame><section className="max-w-3xl py-10">
    <h1 className="mb-6 font-serif text-4xl sm:text-5xl">Test orders</h1>
    {orders.length ? <ul className="divide-y divide-ink/15 rounded-lg border border-ink/10 bg-paper px-5">
      {orders.map(order=><li key={order.id}><Link href={"/account/test-orders/"+order.id} className="flex flex-wrap justify-between gap-3 py-5 hover:underline">
        <span>Test order {order.id.slice(0,8)} · <time dateTime={order.createdAt}>{order.createdAt.slice(0,10)}</time></span>
        <span>{usd(order.totalMinor)}</span>
      </Link></li>)}
    </ul> : <p>No test orders yet.</p>}
  </section></PrototypeFrame>;
}
