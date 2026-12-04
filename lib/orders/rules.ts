export type CartLine = { productId: string; variantId: string; quantity: number };
export type ReceiptLine = CartLine & { title: string; label: string; unitMinor: number };
export type OrderQuote = { lines: ReceiptLine[]; totalMinor: number; currency: "USD"; fingerprint: string };
export type Receipt = { id: string; createdAt: string; totalMinor: number; currency: "USD"; lines: ReceiptLine[] };
export const maxVariantQuantity = 5;
export const maxOrderQuantity = 10;
export const reviewError = "An item or price changed. Review your cart and try again.";
export const currency = "USD";
export const usd = (minor: number) => new Intl.NumberFormat("en-US", {style:"currency", currency}).format(minor / 100);
