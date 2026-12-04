import type { StructureResolver } from "sanity/structure";
import { apiVersion } from "./env";

export const catalogDocumentType = (type: string) => ["menuProduct", "catalogCategory"].includes(type);

export const catalogStructure: StructureResolver = (S) => {
  const products = '_type == "menuProduct" && catalogKind == "merchandise"';
  const list = (id: string, title: string, type: string, filter: string) => S.listItem().id(id).title(title).child(
    S.documentList().id(id).title(title).schemaType(type).apiVersion(apiVersion)
      .filter(filter).initialValueTemplates([])
  );

  return S.list().title("Content").items([
    S.listItem().id("catalog").title("Catalog").child(S.list().id("catalog-workspace").title("Catalog").items([
      list("merchandise", "Merchandise", "menuProduct", products),
      list("categories", "Categories", "catalogCategory", '_type == "catalogCategory"'),
      list("merchandise-drafts", "Drafts", "menuProduct", products + ' && _id in path("drafts.**")'),
      list("merchandise-unavailable", "Unavailable products", "menuProduct", products + ' && availability == "unavailable"'),
      list("legacy-menu", "Existing menu products", "menuProduct", '_type == "menuProduct" && catalogKind != "merchandise"')
    ])),
    ...S.documentTypeListItems().filter((item) => !catalogDocumentType(item.getId() ?? ""))
  ]);
};
