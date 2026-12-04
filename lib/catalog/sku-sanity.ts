import "server-only";

import type { createClient } from "next-sanity";
import type { SkuMutation } from "./sku-reservations";

export function submitCatalogSkuTransaction(client: ReturnType<typeof createClient>, mutations: SkuMutation[]) {
  const { projectId, dataset } = client.config();
  if (projectId !== "rlq7se1n" || dataset !== "staging") {
    throw new Error("Catalog SKU transactions currently require isolated staging");
  }
  // No caller or writer credential is wired into the application.
  return client.mutate(mutations, { visibility: "sync" });
}
