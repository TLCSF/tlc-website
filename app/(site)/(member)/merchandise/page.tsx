import Image from "next/image";
import Link from "next/link";
import { PrototypeFrame } from "@/components/prototype/frame";
import { requirePrototypeMember } from "@/lib/orders/access";
import { fixtureCatalog } from "@/lib/orders/fixtures";

export const dynamic = "force-dynamic";

export default async function MerchandisePage() {
  await requirePrototypeMember();
  const products = fixtureCatalog();
  const categories = [...new Map(products.flatMap(product =>
    (product.categories ?? []).map(category => [category.id, category] as const))).values()];
  return (
    <PrototypeFrame>
      <header className="max-w-2xl py-10 sm:py-14">
        <h1 className="font-serif text-5xl leading-tight sm:text-6xl">Merchandise</h1>
        <p className="mt-3 font-ui text-ink/75">Browse the synthetic catalog and try a test order.</p>
      </header>
      <nav aria-label="Browse categories" className="mb-7 flex gap-3 overflow-x-auto">
        {categories.map(category => <a className="rounded-full border border-ink/20 bg-paper px-4 py-2 font-ui text-sm" key={category.id} href={"#" + category.id}>{category.title}</a>)}
      </nav>
      {categories.map(category => (
        <section key={category.id} id={category.id} className="mb-10 scroll-mt-20">
          <h2 className="mb-5 font-serif text-3xl">{category.title}</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            {products.filter(product => product.categories?.some(item => item.id === category.id)).map(product => (
              <article key={product.id} className="overflow-hidden rounded-lg border border-ink/10 bg-paper">
                <Link href={"/merchandise/" + product.slug} className="block hover:underline">
                  <div className="relative aspect-[4/3] bg-linen">
                    <Image src={product.images[0].url} alt={product.images[0].alt} unoptimized fill className="object-contain" />
                  </div>
                  <div className="flex items-baseline justify-between gap-3 p-5">
                    <h3 className="font-serif text-2xl">{product.title}</h3>
                    <span className="font-ui font-semibold">{product.price}</span>
                  </div>
                </Link>
                {product.availability === "unavailable" && <p className="px-5 pb-5 font-ui text-sm font-semibold">Unavailable</p>}
              </article>
            ))}
          </div>
        </section>
      ))}
    </PrototypeFrame>
  );
}
