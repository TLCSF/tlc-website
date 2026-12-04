import assert from "node:assert/strict";
import test from "node:test";
import { readCatalog } from "../lib/catalog/read.ts";
import { canAccessCatalogStudio, validPrice, validSku } from "../lib/catalog/model.ts";

const merchandise = {
  id: "menuProduct.synthetic-notebook", title: "Synthetic notebook", published: true, memberOnly: true,
  catalogKind: "merchandise", catalogVisible: true, sortOrder: 10, availability: "unavailable",
  primaryCategory: { id: "catalogCategory.stationery", title: "Stationery", order: 1 },
  gallery: [{ url: "https://cdn.sanity.io/images/rlq7se1n/staging/synthetic.jpg", alt: "Notebook cover" }],
  basePrice: { amountMinor: 625, currency: "USD" },
  merchandiseVariants: [{ id: "blue", label: "Blue", sku: "NOTE-BLUE" },
    { id: "white", label: "White", sku: "NOTE-WHITE", availability: "unavailable" }],
  notesForStaff: "Do not serialize"
};
const catalog = (rows, invalid = () => {}) => readCatalog(true, async () => ({ ok: true, data: rows }), invalid);

test("stable document identity and safe projections survive renaming", async () => {
  const result = await catalog([merchandise]);
  assert.equal(result.status, "success");
  const [product] = result.products;
  assert.equal(product.id, merchandise.id);
  assert.equal((await catalog([{ ...merchandise, title: "Renamed" }])).products[0].id, product.id);
  assert.equal(product.price, "$6.25");
  assert.deepEqual(product.variants, ["Blue", "White — Unavailable"]);
  assert.equal(product.availability, "unavailable");
  assert.deepEqual(product.images, merchandise.gallery);
  assert.doesNotMatch(JSON.stringify(result), /NOTE-BLUE|Do not serialize/);
});

test("unpublished, unapproved, and unpriced merchandise stays hidden", async () => {
  for (const patch of [{ published: false }, { memberOnly: false }, { catalogVisible: undefined },
    { basePrice: undefined }]) {
    assert.deepEqual(await catalog([{ ...merchandise, ...patch }]), { status: "empty" });
  }
  assert.equal((await catalog([{ ...merchandise, basePrice: undefined, allowUnpriced: true }])).status, "success");
});

test("reject malformed prices, categories, images, availability and variant IDs", async () => {
  for (const patch of [{ basePrice: { amountMinor: 5.2, currency: "USD" } },
    { primaryCategory: null }, { primaryCategory: { id: "public", title: "Stationery", order: 0 } },
    { id: "public-id" }, { gallery: [] }, { gallery: [{ ...merchandise.gallery[0], alt: " " }] },
    { gallery: [{ url: "https://example.invalid/image", alt: "Notebook" }] },
    { availability: "unknown-value" }, { sortOrder: NaN },
    { merchandiseVariants: [{ id: "same", label: "Blue", sku: "NOTE-A" },
      { id: "same", label: "White", sku: "NOTE-B" }] }]) {
    let diagnostics = 0;
    assert.deepEqual(await catalog([{ ...merchandise, ...patch }], () => diagnostics++),
      { status: "unavailable" });
    assert.equal(diagnostics, 1);
  }
  assert.equal(validSku("note-blue"), false);
  assert.equal(validPrice({ amountMinor: -1, currency: "USD" }), false);
});

test("duplicate SKUs across documents or within a document are withheld", async () => {
  assert.deepEqual(await catalog([merchandise, { ...merchandise, id: "menuProduct.copy" }]),
    { status: "unavailable" });
  assert.deepEqual(await catalog([{ ...merchandise, merchandiseVariants: [
    merchandise.merchandiseVariants[0], { ...merchandise.merchandiseVariants[0], id: "other" }
  ] }]), { status: "unavailable" });
});

test("legacy labels and prices pass through without inventing availability", async () => {
  const result = await catalog([{ id: "fixture.legacy", title: "Synthetic tote", published: true,
    memberOnly: true, price: "Display text", variants: ["Natural"], available: false }]);
  assert.equal(result.products[0].price, "Display text");
  assert.deepEqual(result.products[0].variants, ["Natural"]);
  assert.equal(result.products[0].availability, undefined);
});

test("authorization precedes the provider and empty differs from a failed request", async () => {
  assert.deepEqual(await readCatalog(false, () => assert.fail("Unexpected fetch"), () => {}),
    { status: "denied" });
  assert.deepEqual(await catalog([]), { status: "empty" });
  assert.deepEqual(await readCatalog(true, async () => ({ ok: false }), () => {}),
    { status: "unavailable" });
  assert.deepEqual(await readCatalog(true, async () => { throw new Error("Provider failure"); }, () => {}),
    { status: "unavailable" });
});

test("Studio requires current approved staff or admin", () => {
  for (const profile of [null, { role: "staff", approval: "suspended" },
    { role: "member_active", approval: "approved" }, { role: "staff", approval: "pending" }]) {
    assert.equal(canAccessCatalogStudio(profile), false);
  }
  for (const role of ["staff", "admin"]) assert.equal(canAccessCatalogStudio({ role, approval: "approved" }), true);
});

test("display order uses stable document IDs to break ties", async () => {
  const make = (id, sortOrder) => ({ id, sortOrder, title: "Synthetic item", published: true, memberOnly: true });
  const result = await catalog([make("fixture.z", 1), make("fixture.c", 3), make("fixture.a", 1)]);
  assert.deepEqual(result.products.map(({ id }) => id), ["fixture.a", "fixture.z", "fixture.c"]);
});
