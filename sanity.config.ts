import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { visionTool } from "@sanity/vision";
import type { SanityConfig } from "@/sanity/env";
import { catalogDocumentType, catalogStructure } from "@/sanity/structure";
import { schemaTypes } from "@/sanity/schemaTypes";

export function createStudioConfig({ projectId, dataset }: SanityConfig) {
  return defineConfig({
    name: "the_living_church",
    title: "The Living Church",
    projectId,
    dataset,
    basePath: "/studio",
    plugins: [structureTool({structure: catalogStructure}), visionTool()],
    document: {
      newDocumentOptions: (options) => options.filter(({templateId}) => !catalogDocumentType(templateId)),
      actions: (actions, {schemaType}) => catalogDocumentType(schemaType)
        ? actions.filter(({action}) => action === "discardChanges" || action === "unpublish")
        : actions
    },
    schema: {
      types: schemaTypes
    }
  });
}
