import { PrototypeCart } from "@/components/prototype/cart";
import { PrototypeFrame } from "@/components/prototype/frame";
import { requirePrototypeMember } from "@/lib/orders/access";
import { fixtureCatalog } from "@/lib/orders/fixtures";

export const dynamic = "force-dynamic";
export default async function CartPage() {
  const member=await requirePrototypeMember();
  const labels=fixtureCatalog().flatMap(product=>product.offers.map(offer=>({
    variantId:offer.id,title:product.title,label:offer.label
  })));
  return <PrototypeFrame><PrototypeCart member={member} labels={labels} review={false}/></PrototypeFrame>;
}
