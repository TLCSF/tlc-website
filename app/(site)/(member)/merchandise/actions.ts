"use server";

import { createHash } from "node:crypto";
import { getPrototypeMember } from "@/lib/orders/access";
import { orderByKey, recordOrder } from "@/lib/orders/db";
import { parseCart, quoteCart } from "@/lib/orders/quote";
import { reviewError } from "@/lib/orders/rules";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const knownErrors = new Set([
  "Invalid cart.", "Invalid cart line.", "Invalid product, variant or quantity.",
  "A test order can contain at most ten units.", "This submission key was already used.", reviewError
]);

function message(error: unknown) {
  return error instanceof Error && knownErrors.has(error.message)
    ? error.message : "The test order is temporarily unavailable.";
}

export async function reviewPrototypeCart(input: unknown) {
  if (!await getPrototypeMember()) return { error: "Prototype access unavailable." };
  try { return { quote: quoteCart(parseCart(input)) }; }
  catch (error) { return { error: message(error) }; }
}

export async function submitPrototypeOrder(input: unknown, key: string, fingerprint: string) {
  const member = await getPrototypeMember();
  if (!member) return { error: "Prototype access unavailable." };
  if (typeof key !== "string" || !uuid.test(key) ||
      typeof fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(fingerprint)) {
    return { error: "Review your cart before submitting." };
  }
  try {
    const cart = parseCart(input);
    const hash = createHash("sha256").update(JSON.stringify(cart)).digest("hex");
    const existing = await orderByKey(member, key);
    if (existing) return existing.hash === hash ? { id: existing.id } : { error: "This submission key was already used." };
    const fresh = quoteCart(cart);
    if (fresh.fingerprint !== fingerprint) return { error: reviewError };
    return { id: await recordOrder(member, key, hash, fresh.lines) };
  } catch (error) { return { error: message(error) }; }
}
