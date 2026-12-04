import { defineField, type SanityDocument } from "sanity";
import { availabilityStates, nonblank, validPrice, validSku } from "../../lib/catalog/model";
import { apiVersion } from "../env";

const legacy = ({ document }: { document?: SanityDocument }) => document?.catalogKind !== "merchandise";

export const merchandiseFields = [
  defineField({name: "catalogKind", type: "string", hidden: true, readOnly: true,
    options: {list: ["merchandise"]}}),
  defineField({name: "catalogVisible", title: "Show in member catalog", type: "boolean",
    initialValue: false, hidden: legacy}),
  defineField({name: "primaryCategory", title: "Primary category", type: "reference",
    to: [{type: "catalogCategory"}], hidden: legacy,
    validation: (rule) => rule.custom((value, context) =>
      legacy(context) || value?._ref ? true : "Select a category.")}),
  defineField({name: "merchandiseCategories", title: "Additional categories", type: "array",
    of: [{type: "reference", to: [{type: "catalogCategory"}]}], hidden: legacy,
    validation: (rule) => rule.unique()}),
  defineField({name: "gallery", title: "Product photos", type: "array", hidden: legacy,
    description: "The first photo is the thumbnail. Upload only images approved for public URLs.",
    of: [{type: "image", options: {hotspot: true}, fields: [
      defineField({name: "alt", title: "Alt text", type: "string",
        validation: (rule) => rule.required().custom((value) => nonblank(value) || "Describe the photo.")})
    ]}],
    validation: (rule) => rule.custom((value, context) =>
      legacy(context) || (Array.isArray(value) && value.length > 0) ? true : "Add a product photo.")}),
  defineField({name: "basePrice", title: "Default price", type: "catalogPrice", hidden: legacy}),
  defineField({name: "allowUnpriced", title: "Approved for display without a price", type: "boolean",
    initialValue: false, hidden: legacy, readOnly: true}),
  defineField({name: "availability", title: "Availability", type: "string", initialValue: "unknown",
    options: {list: [...availabilityStates]}, hidden: legacy,
    validation: (rule) => rule.custom((value, context) =>
      legacy(context) || availabilityStates.some((state) => state === value) ? true : "Set the availability.")}),
  defineField({name: "merchandiseVariants", title: "Variants", type: "array", hidden: legacy,
    of: [{type: "catalogVariant"}],
    validation: (rule) => rule.custom(async (value, context) => {
      if (legacy(context)) return true;
      if (!Array.isArray(value) || !value.length) return "Add at least one variant with a SKU.";
      const variants = value.map((entry) => (entry ?? {}) as { sku?: unknown; price?: unknown });
      const skus = variants.map((entry) => entry.sku);
      if (!skus.every(validSku) || new Set(skus).size !== skus.length) return "Use a different valid SKU for every variant.";
      if (context.document?.catalogVisible === true && context.document.allowUnpriced !== true &&
        !validPrice(context.document.basePrice) && variants.some((entry) => !validPrice(entry.price))) {
        return "Set a default price or price each variant before showing this product.";
      }
      const id = context.document?._id?.replace(/^drafts\./, "") ?? "";
      try {
        const client = context.getClient({apiVersion}).withConfig({perspective: "raw", useCdn: false});
        const count = await client.fetch<number>(
          'count(*[_type == "menuProduct" && catalogKind == "merchandise" && !(_id in $own) && count(merchandiseVariants[sku in $skus]) > 0])',
          {own: [id, "drafts." + id], skus}
        );
        return count === 0 || "A SKU is already used by another product.";
      } catch {
        return "SKU uniqueness could not be verified.";
      }
    })})
];
