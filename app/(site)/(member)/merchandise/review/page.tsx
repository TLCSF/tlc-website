import { localDeliveryEnabled } from "@/lib/delivery/access";
import { PrototypeCart } from "@/components/prototype/cart";
import { PrototypeFrame } from "@/components/prototype/frame";
import { requirePrototypeMember } from "@/lib/orders/access";

export const dynamic = "force-dynamic";
export default async function ReviewPage() {
  const member=await requirePrototypeMember();
  return <PrototypeFrame><PrototypeCart member={member} labels={[]} review deliveryEnabled={localDeliveryEnabled()}/></PrototypeFrame>;
}
