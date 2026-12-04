import {
  nonblank, validAvailability, validOrder, validPrice, validSanityImage, validSku,
  type CatalogCategory, type CatalogPrice, type CatalogProduct, type CatalogVariant
} from "./model.ts";

type Row = Record<string, unknown>;
type ProviderResult = { ok: true; data: unknown } | { ok: false };
export type CatalogResult =
  | { status: "success"; products: CatalogProduct[] }
  | { status: "empty" | "unavailable" | "denied" };

const asRow = (value: unknown): Row =>
  value && typeof value === "object" ? value as Row : {};
const strings = (value: unknown) => Array.isArray(value) ? value.filter(nonblank) : undefined;
const optionalText = (value: unknown) => nonblank(value) ? value : undefined;
const protectedId = (value: unknown): value is string =>
  nonblank(value) && value.includes(".") && !/^(drafts|versions)\./.test(value);

function category(value: unknown): CatalogCategory | undefined {
  const { id, title, order } = asRow(value);
  return protectedId(id) && nonblank(title) && validOrder(order) ? { id, title, order } : undefined;
}

function variant(productId: string, value: unknown): CatalogVariant | undefined {
  const { id, label, sku, price, availability } = asRow(value);
  if (!nonblank(id) || !nonblank(label) || !validSku(sku) ||
    (price != null && !validPrice(price)) || (availability != null && !validAvailability(availability))) {
    return undefined;
  }
  return { id: productId + ":" + id, label, sku, price: validPrice(price) ? price : undefined,
    availability: validAvailability(availability) ? availability : undefined };
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export type MerchandiseSelection = {
  product: CatalogProduct;
  offers: Array<{
    id: string; label: string; price: CatalogPrice | undefined; available: boolean;
  }>;
};

function merchandise(row: Row, skuCounts: Map<string, number>): MerchandiseSelection | "unpriced" | undefined {
  const { id, title, gallery, availability, basePrice } = row;
  if (!protectedId(id)) return undefined;
  const primaryCategory = category(row.primaryCategory);
  const additional = Array.isArray(row.merchandiseCategories) ? row.merchandiseCategories.map(category) : [];
  const variants = Array.isArray(row.merchandiseVariants) ? row.merchandiseVariants.map((entry) => variant(id, entry)) : [];
  if (!nonblank(title) || !primaryCategory || additional.some((entry) => !entry) ||
    !validOrder(row.sortOrder) || !validAvailability(availability) || !Array.isArray(gallery) ||
    !gallery.length || !gallery.every(validSanityImage) || !variants.length ||
    variants.some((entry) => !entry || skuCounts.get(entry.sku) !== 1) ||
    new Set(variants.map((entry) => entry?.id)).size !== variants.length ||
    (basePrice != null && !validPrice(basePrice))) return undefined;

  const entries = variants.filter((entry): entry is CatalogVariant => Boolean(entry));
  const prices = entries.map((entry) => entry.price ?? basePrice);
  if (row.allowUnpriced !== true && prices.some((price) => !validPrice(price))) return "unpriced";
  const amounts = prices.filter(validPrice).map((price) => price.amountMinor / 100);
  const minimum = Math.min(...amounts);
  const maximum = Math.max(...amounts);
  const price = amounts.length ? (minimum === maximum ? dollars.format(minimum) :
    dollars.format(minimum) + "–" + dollars.format(maximum)) : undefined;

  const product: CatalogProduct = {
    id, title, categories: [primaryCategory, ...additional.filter((entry): entry is CatalogCategory => Boolean(entry))],
    description: optionalText(row.description), price,
    images: gallery.map(({url, alt}) => ({url, alt})), availability,
    variants: entries.length > 1 ? entries.map((entry) => entry.label +
      (entry.availability === "unavailable" ? " — Unavailable" : "")) : undefined
  };
  return {
    product,
    offers: entries.map((entry, index) => ({
      id: entry.id, label: entry.label,
      price: validPrice(prices[index]) ? prices[index] : undefined,
      available: availability === "available" && (entry.availability ?? availability) === "available"
    }))
  };
}

function countSkus(rows: Row[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.catalogKind !== "merchandise" || !Array.isArray(row.merchandiseVariants)) continue;
    for (const entry of row.merchandiseVariants.map(asRow)) {
      if (validSku(entry.sku)) counts.set(entry.sku, (counts.get(entry.sku) || 0) + 1);
    }
  }
  return counts;
}

export function readMerchandiseSelections(data: unknown): MerchandiseSelection[] {
  if (!Array.isArray(data)) return [];
  const rows = data.map(asRow);
  const counts = countSkus(rows);
  return rows.flatMap((row) => {
    if (row.published !== true || row.memberOnly !== true ||
      row.catalogKind !== "merchandise" || row.catalogVisible !== true) return [];
    const result = merchandise(row, counts);
    return result && result !== "unpriced" ? [result] : [];
  });
}

function legacy(row: Row): CatalogProduct | undefined {
  if (!nonblank(row.id) || !nonblank(row.title)) return undefined;
  const image = { url: row.imageUrl, alt: optionalText(row.imageAlt) || row.title };
  return {
    id: row.id, title: row.title, category: optionalText(row.category),
    displayCategory: optionalText(row.displayCategory),
    additionalDisplayCategories: strings(row.additionalDisplayCategories),
    price: optionalText(row.price), description: optionalText(row.description),
    servingDetails: optionalText(row.servingDetails), variants: strings(row.variants),
    images: validSanityImage(image) ? [image] : []
  };
}

export async function readCatalog(authorized: boolean, fetchRows: () => Promise<ProviderResult>,
  invalid: () => void): Promise<CatalogResult> {
  if (!authorized) return { status: "denied" };
  try {
    const response = await fetchRows();
    if (!response.ok) return { status: "unavailable" };
    if (!Array.isArray(response.data)) {
      invalid();
      return { status: "unavailable" };
    }
    const rows = response.data.map(asRow);
    const skuCounts = countSkus(rows);
    rows.sort((a, b) => {
      const orderA = validOrder(a.sortOrder) ? a.sortOrder : Number.NEGATIVE_INFINITY;
      const orderB = validOrder(b.sortOrder) ? b.sortOrder : Number.NEGATIVE_INFINITY;
      if (orderA !== orderB) return orderA < orderB ? -1 : 1;
      const idA = optionalText(a.id) ?? "";
      const idB = optionalText(b.id) ?? "";
      return idA < idB ? -1 : idA > idB ? 1 : 0;
    });
    const products: CatalogProduct[] = [];
    let malformed = false;
    for (const row of rows) {
      if (row.published !== true || row.memberOnly !== true) continue;
      if (row.catalogKind === "merchandise" && row.catalogVisible !== true) continue;
      const product = row.catalogKind === "merchandise" ? merchandise(row, skuCounts) :
        row.catalogKind == null ? legacy(row) : undefined;
      if (product === "unpriced") continue;
      if (product) products.push("product" in product ? product.product : product);
      else malformed = true;
    }
    if (malformed) invalid();
    if (products.length) return { status: "success", products };
    return { status: malformed ? "unavailable" : "empty" };
  } catch {
    return { status: "unavailable" };
  }
}
