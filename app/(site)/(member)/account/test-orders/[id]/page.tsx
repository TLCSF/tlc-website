import Link from "next/link";
import { notFound } from "next/navigation";
import { PrototypeFrame } from "@/components/prototype/frame";
import { requirePrototypeMember } from "@/lib/orders/access";
import { getOrders } from "@/lib/orders/db";
import { usd } from "@/lib/orders/rules";

export const dynamic = "force-dynamic";
export default async function TestReceiptPage({params,searchParams}: {
  params:Promise<{id:string}>;searchParams:Promise<{confirmed?:string}>;
}) {
  const member=await requirePrototypeMember();
  const {id}=await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [order]=await getOrders(member,id);
  if (!order) notFound();
  const confirmed=(await searchParams).confirmed==="1";
  return <PrototypeFrame><section className="max-w-3xl py-10">
    <h1 className="font-serif text-4xl sm:text-5xl">{confirmed?"Test order recorded":"Test order receipt"}</h1>
    <p className="mt-3 text-sm text-ink/75">Test order {order.id.slice(0,8)} · <time dateTime={order.createdAt}>{order.createdAt.slice(0,10)}</time></p>
    <ul className="mt-6 divide-y divide-ink/15 rounded-lg border border-ink/10 bg-paper px-5">
      {order.lines.map(line=><li key={line.variantId} className="flex justify-between gap-3 py-5"><div>
        <p className="font-serif text-xl">{line.title}</p><p className="text-sm">{line.label} × {line.quantity}</p>
      </div><span>{usd(line.quantity*line.unitMinor)}</span></li>)}
      <li className="flex justify-between py-5 font-semibold"><span>Test total</span><span>{usd(order.totalMinor)}</span></li>
    </ul>
    <Link href="/account/test-orders" className="mt-5 inline-block font-semibold underline">View test order history</Link>
  </section></PrototypeFrame>;
}
