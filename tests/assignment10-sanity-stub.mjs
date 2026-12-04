// Preloaded in the local browser-test server only. No Sanity request leaves the process.
const originalFetch = globalThis.fetch;
const assertNoStore = (options) => {
  if (options?.cache !== "no-store") throw new Error("Catalog query was cacheable");
};

globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (["127.0.0.1", "localhost"].includes(url.hostname)) return originalFetch(input, options);
  if (url.origin !== "https://rlq7se1n.api.sanity.io" ||
    !url.pathname.endsWith("/data/query/staging")) throw new Error("Unexpected external fixture request");

  const query = url.searchParams.get("query") ?? "";
  if (!query.includes('"menuProduct"')) return Response.json({ result: [] });
  assertNoStore(options);
  await originalFetch(process.env.TLC_CATALOG_FIXTURE_COUNTER);
  const base = {
    catalogKind: "merchandise", catalogVisible: true, published: true, memberOnly: true,
    sortOrder: 10, availability: "unavailable",
    basePrice: { amountMinor: 625, currency: "USD" },
    primaryCategory: { id: "catalogCategory.stationery", title: "Stationery", order: 1 },
    gallery: [{ url: "https://cdn.sanity.io/images/rlq7se1n/staging/synthetic.jpg", alt: "Notebook cover" }],
    merchandiseVariants: [{ id: "blue", label: "Blue", sku: "DEMO-SKU-PRIVATE" }]
  };
  return Response.json({ result: [
    { ...base, id: "menuProduct.synthetic-notebook", title: "Fixture Stationery Notebook",
      notesForStaff: "Fixture private staff field" },
    { ...base, id: "menuProduct.synthetic-hidden", title: "Fixture Hidden Bookmark", published: false,
      merchandiseVariants: [{ id: "green", label: "Green", sku: "DEMO-HIDDEN" }] }
  ] });
};
