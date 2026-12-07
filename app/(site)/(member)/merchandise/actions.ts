"use server";

import { createHash } from "node:crypto";
import { getPrototypeMember } from "@/lib/orders/access";
import { orderByKey, recordDeliveryOrder, recordOrder } from "@/lib/orders/db";
import { parseCart, quoteCart } from "@/lib/orders/quote";
import { localDeliveryEnabled } from "@/lib/delivery/access";
import { deliveryOption } from "@/lib/delivery/policy";
import { reviewError } from "@/lib/orders/rules";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const knownErrors = new Set([
  "Invalid cart.", "Invalid cart line.", "Invalid product, variant or quantity.",
  "Delivery is unavailable for this test destination.", "A test order can contain at most ten units.", "This submission key was already used.", reviewError
]);

function message(error: unknown) {
  return error instanceof Error && knownErrors.has(error.message)
    ? error.message : "The test order is temporarily unavailable.";
}

function review(input: unknown, destination?: unknown) {
  const cart = parseCart(input);
  const merchandise = quoteCart(cart);
  const delivery = destination === undefined ? undefined : localDeliveryEnabled() ? deliveryOption(destination) : null;
  if (delivery === null) throw new Error("Delivery is unavailable for this test destination.");
  const fingerprint = delivery
    ? createHash("sha256").update(JSON.stringify([merchandise.fingerprint, delivery])).digest("hex")
    : merchandise.fingerprint;
  return { cart, quote: { ...merchandise, fingerprint, delivery } };
}

export async function reviewPrototypeCart(input: unknown, destination?: unknown) {
  if (!await getPrototypeMember()) return { error: "Prototype access unavailable." };
  try { return { quote: review(input, destination).quote }; }
  catch (error) { return { error: message(error) }; }
}

export async function submitPrototypeOrder(input: unknown, key: string, fingerprint: string, destination?: unknown) {
  const member = await getPrototypeMember();
  if (!member) return { error: "Prototype access unavailable." };
  if (typeof key !== "string" || !uuid.test(key) ||
      typeof fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(fingerprint)) {
    return { error: "Review your cart before submitting." };
  }
  try {
    const cart = parseCart(input);
    const delivery = destination === undefined ? undefined : localDeliveryEnabled() ? deliveryOption(destination) : null;
    if (delivery === null) throw new Error("Delivery is unavailable for this test destination.");
    const hash = createHash("sha256").update(JSON.stringify(delivery ? [cart, delivery] : cart)).digest("hex");
    const existing = await orderByKey(member, key);
    if (existing) return existing.hash === hash ? { id: existing.id } : { error: "This submission key was already used." };
    const { quote: fresh } = review(cart, destination);
    if (fresh.fingerprint !== fingerprint) return { error: reviewError };
    return { id: fresh.delivery
      ? await recordDeliveryOrder(member, key, hash, fresh.lines, fresh.delivery)
      : await recordOrder(member, key, hash, fresh.lines) };
  } catch (error) { return { error: message(error) }; }
}
