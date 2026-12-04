import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { visionTool } from "@sanity/vision";
import type { SanityConfig } from "@/sanity/env";
import { schemaTypes } from "@/sanity/schemaTypes";

export function createStudioConfig({ projectId, dataset }: SanityConfig) {
  return defineConfig({
    name: "the_living_church",
    title: "The Living Church",
    projectId,
    dataset,
    basePath: "/studio",
    plugins: [structureTool(), visionTool()],
    schema: {
      types: schemaTypes
    }
  });
}
