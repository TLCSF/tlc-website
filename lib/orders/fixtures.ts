import { readMerchandiseSelections } from "../catalog/read.ts";

const category = { id: "catalogCategory.tlc-a10-stationery", title: "Stationery", order: 10 };
const image = (file: string, alt: string) => ({
  url: "https://cdn.sanity.io/images/rlq7se1n/staging/" + file,
  alt
});

const common = {
  published: true, memberOnly: true, catalogKind: "merchandise", catalogVisible: true,
  primaryCategory: category
};

export const notebookId = "tlcStagingFixture.notebook";
export const toteId = "tlcStagingFixture.tote";

export const fixtureRows = [
  {
    ...common, id: notebookId, title: "Grid Notebook", sortOrder: 10,
    description: "A compact notebook with grid pages for notes and sketches.",
    availability: "available", basePrice: { amountMinor: 600, currency: "USD" },
    gallery: [image("notebook-cover", "Synthetic green notebook cover"), image("notebook-grid", "Synthetic notebook grid page")],
    merchandiseVariants: [{ id: "grid", sku: "TLC-A10-NOTE-GRID", label: "Grid" }]
  },
  {
    ...common, id: toteId, title: "Canvas Tote", sortOrder: 20,
    description: "A reusable canvas tote with two color options.",
    availability: "unavailable", basePrice: { amountMinor: 1200, currency: "USD" },
    gallery: [image("canvas-tote", "Synthetic canvas tote illustration")],
    merchandiseVariants: [
      { id: "natural", sku: "TLC-A10-TOTE-NAT", label: "Natural" },
      { id: "blue", sku: "TLC-A10-TOTE-BLU", label: "Blue" }
    ]
  }
];

export const prototypeSlugs = {
  [notebookId]: "tlc-staging-grid-notebook",
  [toteId]: "tlc-staging-canvas-tote"
};

export function fixtureCatalog() {
  return readMerchandiseSelections(fixtureRows).map(({ product, offers }) => ({
    ...product, offers, slug: prototypeSlugs[product.id as keyof typeof prototypeSlugs],
    images: product.images.map(({url, alt}) => ({
      url: "/merchandise/image/" + new URL(url).pathname.split("/").at(-1), alt
    }))
  }));
}
