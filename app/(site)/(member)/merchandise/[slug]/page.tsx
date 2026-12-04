import { notFound } from "next/navigation";
import { PrototypeDetail } from "@/components/prototype/detail";
import { PrototypeFrame } from "@/components/prototype/frame";
import { requirePrototypeMember } from "@/lib/orders/access";
import { fixtureCatalog } from "@/lib/orders/fixtures";

export const dynamic = "force-dynamic";

export default async function ProductPage({params}: {params: Promise<{slug: string}>}) {
  const member = await requirePrototypeMember();
  const {slug} = await params;
  const product = fixtureCatalog().find(item => item.slug === slug);
  if (!product) notFound();
  return <PrototypeFrame>
    <header className="py-8">
      <h1 className="font-serif text-4xl sm:text-5xl">{product.title}</h1>
      <p className="mt-3 text-ink/75">{product.description}</p>
    </header>
    <PrototypeDetail member={member} productId={product.id} images={product.images} offers={product.offers}/>
  </PrototypeFrame>;
}
