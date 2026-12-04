import type { CartLine } from "@/lib/orders/rules";

const key = (member: string) => "tlc-prototype-cart:" + member;

export function readCart(member: string): CartLine[] {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(key(member)) || "[]");
    return Array.isArray(data) ? data.filter(line => typeof line?.variantId === "string" &&
      typeof line.productId === "string" && Number.isInteger(line.quantity)) : [];
  } catch { return []; }
}

export function saveCart(member: string, lines: CartLine[]) {
  sessionStorage.setItem(key(member), JSON.stringify(lines));
}

export function submissionKey(member: string, fingerprint: string) {
  const entry = key(member) + ":submission";
  const saved = sessionStorage.getItem(entry)?.split(":");
  if (saved?.[0] === fingerprint && saved[1]) return saved[1];
  const id = crypto.randomUUID();
  sessionStorage.setItem(entry, fingerprint + ":" + id);
  return id;
}

export function clearSubmission(member: string) {
  sessionStorage.removeItem(key(member) + ":submission");
}
