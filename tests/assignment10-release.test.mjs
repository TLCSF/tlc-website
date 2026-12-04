import assert from "node:assert/strict";
import test from "node:test";
import { commitCatalogSkus, skuReservationId } from "../lib/catalog/sku-reservations.ts";
import { allowsLegacyPublication, catalogActions } from "../sanity/catalog-actions.ts";

const variant = (sku, key = "variant-a") => ({ _key: key, sku, label: "Synthetic option" });
const product = (name, ...merchandiseVariants) => ({
  _id: `menuProduct.${name}`, _type: "menuProduct", catalogKind: "merchandise",
  title: "Synthetic item", merchandiseVariants
});

// Model Sanity's strict creates, revision preconditions and all-or-nothing commit locally.
function transactionalStore() {
  let records = new Map();
  let revision = 0;
  return {
    read: (id) => structuredClone(records.get(id)),
    snapshot: () => structuredClone(records),
    async commit(mutations) {
      await Promise.resolve();
      const next = structuredClone(records);
      for (const mutation of mutations) {
        if (mutation.create) {
          const doc = mutation.create;
          if (next.has(doc._id)) throw new Error("strict create conflict");
          next.set(doc._id, { ...doc, _rev: String(++revision) });
        } else if (mutation.patch) {
          const { id, ifRevisionID, set } = mutation.patch;
          const doc = next.get(id);
          if (!doc || doc._rev !== ifRevisionID) throw new Error("revision conflict");
          next.set(id, { ...doc, ...set, _rev: String(++revision) });
        } else next.delete(mutation.delete.id);
      }
      records = next;
    }
  };
}

test("reject duplicate SKUs and collide atomically across simultaneous claims", async () => {
  const store = transactionalStore();
  await assert.rejects(commitCatalogSkus(product("a", variant("NOTE"), variant("NOTE", "b")),
    null, [], store.commit), /Duplicate/);
  const outcomes = await Promise.allSettled([
    commitCatalogSkus(product("a", variant("NOTE"), variant("A-ONLY", "b")), null, [], store.commit),
    commitCatalogSkus(product("b", variant("B-ONLY", "b"), variant("NOTE")), null, [], store.commit)
  ]);
  assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
  const owner = store.read(skuReservationId("NOTE"));
  assert.equal(owner.variantKey, "variant-a");
  const names = [...store.snapshot().keys()].sort();
  assert.deepEqual(names, (owner.productId === "menuProduct.a"
    ? ["menuProduct.a", "catalogSku.A-ONLY", "catalogSku.NOTE"]
    : ["menuProduct.b", "catalogSku.B-ONLY", "catalogSku.NOTE"]).sort());
});

test("stale product or reservation revision cannot leave partial changes", async () => {
  const store = transactionalStore();
  const initial = product("a", variant("NOTE"));
  await commitCatalogSkus(initial, null, [], store.commit);
  const live = store.read(initial._id);
  const reservation = store.read(skuReservationId("NOTE"));
  const before = store.snapshot();
  for (const [row, claim] of [[{ ...live, _rev: "stale" }, reservation],
    [live, { ...reservation, _rev: "stale" }]]) {
    await assert.rejects(commitCatalogSkus(product("a", variant("NEW")), row, [claim], store.commit),
      /revision conflict/);
    assert.deepEqual(store.snapshot(), before);
  }
  await commitCatalogSkus(product("a", variant("NEW")), live, [reservation], store.commit);
  assert.equal(store.read(skuReservationId("NOTE")), undefined);
  assert.equal(store.read(skuReservationId("NEW")).variantKey, "variant-a");
});

test("SKU ownership stays bound to the persistent product and variant", async () => {
  const store = transactionalStore();
  const initial = product("a", variant("NOTE"));
  await commitCatalogSkus(initial, null, [], store.commit);
  const live = store.read(initial._id);
  const reservation = store.read(skuReservationId("NOTE"));
  await assert.rejects(commitCatalogSkus(product("a", variant("NOTE", "different")), live, [reservation],
    store.commit), /ownership cannot move/);
  await assert.rejects(commitCatalogSkus(product("b", variant("NOTE")), null, [reservation],
    store.commit), /already reserved/);
  await commitCatalogSkus({ ...initial, title: "Renamed item" }, live, [reservation], store.commit);
  assert.equal(store.read(skuReservationId("NOTE")).productId, initial._id);
  assert.equal(store.read(skuReservationId("NOTE")).variantKey, "variant-a");
});

test("restore symmetric legacy actions and keep new merchandise and categories gated", () => {
  const legacy = { _type: "menuProduct" };
  const merchandise = { ...legacy, catalogKind: "merchandise" };
  assert.ok(allowsLegacyPublication("menuProduct.legacy", [legacy]));
  assert.ok(allowsLegacyPublication("tlcStagingFixture.notebook", [legacy, null]));
  for (const documents of [[null], [merchandise], [legacy, merchandise]]) {
    assert.equal(allowsLegacyPublication("menuProduct.legacy", documents), false);
  }
  assert.equal(allowsLegacyPublication("root-id", [legacy]), false);
  const actions = ["publish", "unpublish", "discardChanges", "duplicate", "schedule"].map((name) =>
    Object.assign(() => ({ label: name }), { action: name }));
  const menu = catalogActions(actions, "menuProduct", "draft");
  for (const action of menu.filter((entry) => entry.action !== "discardChanges")) {
    assert.equal(action({ id: "menuProduct.legacy", published: legacy })?.label, action.action);
    assert.equal(action({ id: "menuProduct.legacy", draft: merchandise, published: legacy }), null);
  }
  assert.deepEqual(menu.map((x) => x.action), ["publish", "unpublish", "discardChanges"]);
  assert.deepEqual(catalogActions(actions, "menuProduct", "version").map((x) => x.action), ["discardChanges"]);
  assert.deepEqual(catalogActions(actions, "catalogCategory", "draft").map((x) => x.action), ["discardChanges"]);
  assert.equal(catalogActions(actions, "page", "draft"), actions);
});
