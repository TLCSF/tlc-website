import type { DocumentActionComponent } from "sanity";

type CatalogDocument = { _type: string; catalogKind?: unknown };

export function allowsLegacyPublication(id: string, documents: (CatalogDocument | null | undefined)[]) {
  // Previously imported legacy records and the original synthetic fixtures use these namespaces.
  if (!/^(menuProduct|tlcStagingFixture)\.[a-zA-Z0-9_.-]+$/.test(id)) return false;
  const existing = documents.filter((document) => document != null);
  return existing.length > 0 &&
    existing.every((document) => document._type === "menuProduct" && document.catalogKind == null);
}

export function catalogActions(actions: DocumentActionComponent[], schemaType: string,
  versionType: string): DocumentActionComponent[] {
  if (schemaType !== "menuProduct" && schemaType !== "catalogCategory") return actions;
  return actions.flatMap((action) => {
    if (action.action === "discardChanges") return [action];
    if (schemaType !== "menuProduct" || !["draft", "published"].includes(versionType) ||
      (action.action !== "publish" && action.action !== "unpublish")) return [];
    const LegacyPublication: DocumentActionComponent = (props) => {
      const result = action(props);
      return allowsLegacyPublication(props.id, [props.draft, props.published, props.version]) ? result : null;
    };
    LegacyPublication.action = action.action;
    return [LegacyPublication];
  });
}
