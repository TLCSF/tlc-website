import { validSku } from "./model.ts";

export type SkuVariant = { _key: string; sku: string };
export type SkuOwner = { productId: string; variantKey: string };
type Reservation = SkuOwner & { _id: string; _rev: string; sku: string };
type Document = Record<string, unknown> & { _id: string; _type: string };

export type SkuMutation =
  | { create: Document }
  | { patch: { id: string; ifRevisionID: string; set: Record<string, unknown> } }
  | { delete: { id: string } };

type Product = Document & { _type: "menuProduct"; catalogKind: "merchandise";
  merchandiseVariants: SkuVariant[] };
type CurrentProduct = { _id: string; _rev: string; merchandiseVariants: SkuVariant[] };

function owners(productId: string, variants: SkuVariant[]) {
  const owners = new Map<string, SkuOwner>();
  const keys = new Set<string>();
  for (const { _key, sku } of variants) {
    if (!validSku(sku) || !/^[a-zA-Z0-9_-]+$/.test(_key) || owners.has(sku) || keys.has(_key)) {
      throw new Error("Duplicate or invalid SKU or variant key");
    }
    owners.set(sku, { productId, variantKey: _key });
    keys.add(_key);
  }
  return owners;
}

export function skuReservationId(sku: string): string {
  if (!validSku(sku)) throw new Error("Invalid SKU");
  return "catalogSku." + sku;
}

/**
 * Plan and submit one transaction. The caller must load the current product and
 * all reservations for both SKU sets, and restrict this write path to approved publishers.
 */
export async function commitCatalogSkus(next: Product, previous: CurrentProduct | null,
  reservations: readonly Reservation[], commit: (mutations: SkuMutation[]) => Promise<unknown>) {
  const { _id, _type, catalogKind, merchandiseVariants, ...fields } = next;
  if (!/^(menuProduct|tlcStagingFixture)\.[a-zA-Z0-9_.-]+$/.test(_id) ||
    _type !== "menuProduct" || catalogKind !== "merchandise" || !merchandiseVariants.length ||
    (previous && (previous._id !== _id || !previous._rev)) ||
    Object.keys(fields).some((key) => key.startsWith("_"))) {
    throw new Error("Invalid catalog publication");
  }
  const desired = owners(_id, merchandiseVariants);
  const old = owners(_id, previous?.merchandiseVariants ?? []);
  const claims = new Map(reservations.map((reservation) => [reservation._id, reservation]));
  const mutations: SkuMutation[] = [];

  for (const sku of new Set([...old.keys(), ...desired.keys()])) {
    const id = skuReservationId(sku);
    const claim = claims.get(id);
    const existingOwner = old.get(sku);
    const nextOwner = desired.get(sku);
    if (existingOwner) {
      if (!claim || !claim._rev || claim.sku !== sku ||
        claim.productId !== _id || claim.variantKey !== existingOwner.variantKey) {
        throw new Error("Existing SKU ownership could not be verified");
      }
      if (nextOwner && nextOwner.variantKey !== existingOwner.variantKey) {
        throw new Error("SKU ownership cannot move to another variant");
      }
      // Check the existing claim revision before keeping or releasing it.
      mutations.push({ patch: { id, ifRevisionID: claim._rev, set: existingOwner } });
      if (!nextOwner) mutations.push({ delete: { id } });
    } else {
      if (!nextOwner || claim) throw new Error("SKU is already reserved");
      // Strict create makes concurrent claims fail at the dataset boundary.
      mutations.push({ create: { _id: id, _type: "catalogSkuReservation", sku, ...nextOwner } });
    }
  }

  const values = { ...fields, catalogKind, merchandiseVariants };
  mutations.push(previous
    ? { patch: { id: _id, ifRevisionID: previous._rev, set: values } }
    : { create: { _id, _type, ...values } });
  return commit(mutations);
}
