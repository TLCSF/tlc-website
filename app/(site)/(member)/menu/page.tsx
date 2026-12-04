import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MemberShell } from "@/components/member-shell";
import type { CatalogProduct } from "@/lib/catalog/model";
import { getMemberCatalog } from "@/lib/catalog/server";
import { isMenuOpenForClientReview } from "@/lib/menu-gate";
import { getCurrentProfile, isActiveMember } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sacrament Menu Access",
  description: "Learn how active TLC members access the sacrament menu."
};

export default async function MenuPage() {
  const menuOpenForClientReview = isMenuOpenForClientReview();
  const profile = await getCurrentProfile();
  const active = isActiveMember(profile);

  if (!active) {
    return <MenuAccessPage signedIn={Boolean(profile)} />;
  }

  const result = await getMemberCatalog(profile);
  const menuContent = result.status === "success" ? (
    <MenuProductSections groupedProducts={groupMenuProducts(result.products)} />
  ) : (
    <section className="rounded-lg bg-paper p-6" aria-labelledby="menu-status">
      <h2 id="menu-status" className="font-serif text-2xl">
        {result.status === "empty" ? "No items are listed right now" : "The menu is temporarily unavailable"}
      </h2>
      <p className="mt-3 text-ink/75">
        {result.status === "empty"
          ? "Please check back for updates."
          : "Please try again in a few minutes."}
      </p>
    </section>
  );

  if (menuOpenForClientReview) {
    return <PublicMenuPreviewShell>{menuContent}</PublicMenuPreviewShell>;
  }

  return (
    <MemberShell title="Sacrament Menu">
      {menuContent}
    </MemberShell>
  );
}

function MenuProductSections({
  groupedProducts
}: {
  groupedProducts: MenuGroup[];
}) {
  return (
    <div className="grid gap-12">
      <SacramentMenuNotice />
      <CategoryNavigation categories={groupedProducts} />
      {groupedProducts.map(({ id, title, products }) => (
        <section
          key={id}
          id={id}
          aria-labelledby={`${id}-heading`}
          className="scroll-mt-24"
        >
          <div className="rounded-lg bg-black px-6 py-10 text-center shadow-soft sm:py-12">
            <h2
              id={`${id}-heading`}
              className="font-serif text-5xl font-semibold leading-none text-creme sm:text-6xl"
            >
              {title}
            </h2>
          </div>
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {products.map((product) => (
              <MenuProductCard
                key={product.id}
                product={product}
                displayCategory={title}
              />
            ))}
          </div>
          <div className="mt-6 text-right">
            <Link
              href="#menu-categories"
              className="font-ui text-sm font-semibold text-gold underline-offset-4 hover:underline"
            >
              Back to categories
            </Link>
          </div>
        </section>
      ))}
      <SacramentMenuNotice />
    </div>
  );
}

function CategoryNavigation({ categories }: { categories: Pick<MenuGroup, "id" | "title">[] }) {
  return (
    <nav
      id="menu-categories"
      aria-label="Browse sacrament menu categories"
      className="scroll-mt-24 rounded-lg border border-ink/10 bg-paper p-5 shadow-sm sm:p-6"
    >
      <p className="font-ui text-sm font-semibold uppercase tracking-[0.16em] text-gold">
        Browse by category
      </p>
      <div className="mt-4 flex gap-3 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {categories.map(({ id, title }) => (
          <Link
            key={id}
            href={`#${id}`}
            className="shrink-0 rounded-full border border-ink/15 bg-linen px-4 py-2 font-ui text-sm font-semibold text-ink transition hover:border-gold hover:text-gold"
          >
            {title}
          </Link>
        ))}
      </div>
    </nav>
  );
}

function SacramentMenuNotice() {
  return (
    <div className="max-w-5xl font-ui text-xs leading-6 text-ink/55 sm:text-sm">
      <p>
        All taxes are included. Sacraments are never for sale but with purchase
        of a prayer card or crystal you may be eligible to receive sacraments
        for free.
      </p>
    </div>
  );
}

function PublicMenuPreviewShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="bg-linen py-10 sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-gold">
            Member area
          </p>
          <h1 className="mt-2 font-serif text-4xl leading-tight sm:text-5xl">
            Sacrament Menu
          </h1>
        </div>
        {children}
      </div>
    </main>
  );
}

const categoryOrder = [
  "Mushrooms",
  "Exotics",
  "Gummies",
  "Chocolate",
  "Tinctures",
  "Microdose",
  "Capsules",
  "Tablets",
  "Beverages",
  "Miscellaneous"
];

const categoryAliases: Record<string, string> = {
  "Capsules & Microdose": "Microdose",
  "Microdose Capsules": "Microdose",
  "Gummies & Lozenges": "Gummies",
  "Beverages & Pantry": "Beverages",
  "Prepared Foods": "Miscellaneous",
  Extracts: "Tinctures",
  Sprays: "Tinctures",
  Support: "Miscellaneous",
  Education: "Miscellaneous"
};

type MenuGroup = { id: string; title: string; order: number; products: CatalogProduct[] };

function groupMenuProducts(products: CatalogProduct[]): MenuGroup[] {
  const groups = new Map<string, MenuGroup>();
  for (const product of products) {
    const categories = product.categories?.map(({id, title, order}) => ({id: "catalog-" + id, title, order})) ??
      getProductCategories(product).map((title) => ({
        id: categoryId(title), title,
        order: categoryOrder.includes(title) ? categoryOrder.indexOf(title) : categoryOrder.length
      }));
    for (const category of new Map(categories.map((entry) => [entry.id, entry])).values()) {
      const group = groups.get(category.id) ?? { ...category, products: [] };
      group.products.push(product);
      groups.set(category.id, group);
    }
  }
  return Array.from(groups.values()).sort((a, b) =>
    a.order - b.order || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

function categoryId(category: string) {
  return `menu-${category
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;
}

function getProductCategories(product: CatalogProduct) {
  const primaryCategory =
    product.displayCategory || product.category || "Miscellaneous";
  const categories = [
    primaryCategory,
    ...(product.additionalDisplayCategories || [])
  ].map((category) => categoryAliases[category] || category);

  return [...new Set(categories)];
}

function MenuProductCard({
  product,
  displayCategory
}: {
  product: CatalogProduct;
  displayCategory: string;
}) {
  const image = product.images[0];
  return (
    <article className="overflow-hidden rounded-lg border border-ink/10 bg-paper shadow-sm">
      {image ? (
        <div className="relative aspect-square bg-linen">
          <Image
            src={image.url}
            alt={image.alt}
            fill
            sizes="(min-width: 768px) 50vw, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
      <div className="p-5 sm:p-6">
        {displayCategory ? (
          <p className="mb-3 font-ui text-xs font-semibold uppercase tracking-[0.16em] text-gold">
            {displayCategory}
          </p>
        ) : null}
        <div className="flex items-start justify-between gap-4">
          <h3 className="font-ui text-xl font-semibold leading-tight text-ink">
            {product.title}
          </h3>
          {product.price ? (
            <p className="font-ui shrink-0 text-lg font-semibold text-gold">
              {product.price}
            </p>
          ) : null}
        </div>
        {product.availability === "unavailable" ? (
          <p className="mt-3 font-ui text-sm font-semibold text-ink">Unavailable</p>
        ) : null}
        {product.servingDetails ? (
          <p className="mt-4 font-ui text-sm font-semibold text-ink/65">
            {product.servingDetails}
          </p>
        ) : null}
        {product.description ? (
          <p className="mt-3 whitespace-pre-line leading-7 text-ink/75">
            {product.description}
          </p>
        ) : null}
        {product.variants?.length ? (
          <ul className="mt-4 grid gap-1 text-sm leading-6 text-ink/70">
            {product.variants.map((variant) => (
              <li key={variant}>- {variant}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}

function MenuAccessPage({ signedIn }: { signedIn: boolean }) {
  const steps = [
    "Create your free membership",
    "Sign the digital waiver",
    "Activate your account",
    "Access the sacrament menu"
  ];

  return (
    <main className="bg-linen">
      <section className="mx-auto grid min-h-[calc(100dvh-73px)] max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-gold">
            Member sacrament menu
          </p>
          <h1 className="mt-3 max-w-3xl font-serif text-5xl font-semibold leading-[0.95] text-ink sm:text-6xl lg:text-7xl">
            Membership Required
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-ink/75">
            The sacrament menu is available to active members of The Living Church.{" "}
            {signedIn
              ? "Check your account for your membership status and next steps."
              : "Membership is free. Sign in or learn how to join."}
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href={signedIn ? "/account" : "/login"}
              className="inline-flex min-h-12 items-center justify-center rounded-md bg-gold px-6 py-3 font-ui text-sm font-semibold text-black transition hover:bg-gold/85"
            >
              {signedIn ? "View Account Status" : "Member Login"}
            </Link>
            {!signedIn && (
              <Link
                href="/membership"
                className="inline-flex min-h-12 items-center justify-center rounded-md border border-gold px-6 py-3 font-ui text-sm font-semibold text-gold transition hover:bg-gold hover:text-black"
              >
                Become a Member
              </Link>
            )}
          </div>
        </div>
        <div className="rounded-lg border border-ink/10 bg-paper p-6 shadow-soft sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-gold">
            How access works
          </p>
          <ol className="mt-6 grid gap-4">
            {steps.map((step, index) => (
              <li key={step} className="flex gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black font-ui text-sm font-semibold text-creme">
                  {index + 1}
                </span>
                <span className="pt-1 font-ui text-base font-semibold text-ink">
                  {step}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </main>
  );
}
