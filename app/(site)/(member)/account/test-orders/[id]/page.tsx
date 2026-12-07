import Link from "next/link";
import { notFound } from "next/navigation";
import { PrototypeFrame } from "@/components/prototype/frame";
import { requirePrototypeMember } from "@/lib/orders/access";
import { localDeliveryEnabled } from "@/lib/delivery/access";
import { deliveryLabels, deliveryOption, type DeliverySummary } from "@/lib/delivery/policy";
import { usd } from "@/lib/orders/rules";
import { getOwnerDelivery, getOrders } from "@/lib/orders/db";
import { ReceiptLines } from "@/components/prototype/receipt-lines";

export const dynamic = "force-dynamic";
export default async function TestReceiptPage({params,searchParams}: {
  params:Promise<{id:string}>;searchParams:Promise<{confirmed?:string}>;
}) {
  const member=await requirePrototypeMember();
  const {id}=await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [order]=await getOrders(member,id);
  if (!order) notFound();
  const delivery = localDeliveryEnabled() ? await getOwnerDelivery<DeliverySummary>(member,id).catch(()=>undefined) : null;
  const confirmed=(await searchParams).confirmed==="1";
  return <PrototypeFrame><section className="max-w-3xl py-10">
    <h1 className="font-serif text-4xl sm:text-5xl">{confirmed?"Test order recorded":"Test order receipt"}</h1>
    <p className="mt-3 text-sm text-ink/75">Test order {order.id.slice(0,8)} · <time dateTime={order.createdAt}>{order.createdAt.slice(0,10)}</time></p>
    <div className="mt-6"><ReceiptLines totalMinor={order.totalMinor}
      lines={order.lines.map(line => ({ ...line, key: line.variantId }))} /></div>
    {delivery && <section className="mt-5 grid gap-2 rounded-lg bg-paper p-4" aria-label="Local delivery simulation">
      <h2 className="font-serif text-xl">Local delivery simulation</h2>
      <p>{deliveryOption(delivery.destination)?.label} · {deliveryLabels[delivery.status]}</p>
      <p>Simulated fee {usd(delivery.feeMinor)}</p>
      <p className="font-semibold">Simulated total {usd(order.totalMinor + delivery.feeMinor)}</p>
    </section>}
    {delivery === undefined && <p role="status">Delivery simulation status is temporarily unavailable.</p>}
    <Link href="/account/test-orders" className="mt-5 inline-block font-semibold underline">View test order history</Link>
  </section></PrototypeFrame>;
}
