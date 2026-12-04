import {createHash} from "node:crypto";
import {notebookId, toteId, fixtureCatalog} from "./fixtures.ts";
import {maxOrderQuantity, maxVariantQuantity, reviewError, type CartLine, type OrderQuote} from "./rules.ts";

const approvedProducts = new Set([notebookId, toteId]);

export function parseCart(value: unknown): CartLine[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > maxOrderQuantity) throw new Error("Invalid cart.");
  const lines: CartLine[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const item of value) {
    if (!item || typeof item !== "object" || Object.keys(item).sort().join() !== "productId,quantity,variantId") {
      throw new Error("Invalid cart line.");
    }
    const {productId, variantId, quantity} = item;
    if (!approvedProducts.has(productId) || typeof variantId !== "string" ||
      !/^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_-]+$/.test(variantId) || variantId.length > 160 ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > maxVariantQuantity ||
      seen.has(variantId)) throw new Error("Invalid product, variant or quantity.");
    total += quantity;
    seen.add(variantId);
    lines.push({productId, variantId, quantity});
  }
  if (total > maxOrderQuantity) throw new Error("A test order can contain at most ten units.");
  return lines.sort((a,b) => a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0);
}

export function quoteCart(lines: CartLine[], catalog = fixtureCatalog()): OrderQuote {
  const priced = lines.map(line => {
    const product = catalog.find(item => item.id === line.productId);
    const option = product?.offers.find(item => item.id === line.variantId);
    if (!product || !option?.available || !option.price) throw new Error(reviewError);
    return { ...line, title: product.title, label: option.label, unitMinor: option.price.amountMinor };
  });
  const totalMinor = priced.reduce((sum, line) => sum + line.unitMinor * line.quantity, 0);
  if (!Number.isSafeInteger(totalMinor)) throw new Error("Invalid total.");
  return {lines: priced, totalMinor, currency: "USD",
    fingerprint: createHash("sha256").update(JSON.stringify(priced)).digest("hex")};
}
