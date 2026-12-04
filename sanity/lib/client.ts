import "server-only";

import { createClient } from "next-sanity";
import { apiVersion, sanityConfiguration } from "@/sanity/env";
import { readSanityContent } from "./read-content";

export async function sanityFetch<T>({
  operation,
  query,
  params = {}
}: {
  operation: string;
  query: string;
  params?: Record<string, string | number | boolean>;
}) {
  return readSanityContent(sanityConfiguration, process.env.SANITY_API_READ_TOKEN, (config) => {
    const client = createClient({
      ...config,
      apiVersion,
      useCdn: false,
      perspective: "published"
    });
    return client.fetch<T>(query, params, { next: { revalidate: 60 } });
  }, (reason) => console.warn("[sanity] Content unavailable", { operation, reason }));
}
