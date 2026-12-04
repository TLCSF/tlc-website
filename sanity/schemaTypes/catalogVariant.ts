import { defineField, defineType } from "sanity";
import { availabilityStates, validSku } from "../../lib/catalog/model";

export const catalogPrice = defineType({
  name: "catalogPrice",
  title: "Price",
  type: "object",
  fields: [
    defineField({name: "amountMinor", title: "Amount in cents", type: "number",
      validation: (rule) => rule.required().integer().min(0).max(Number.MAX_SAFE_INTEGER)}),
    defineField({name: "currency", type: "string", initialValue: "USD", readOnly: true,
      validation: (rule) => rule.required().custom((value) => value === "USD" || "Use USD.")})
  ]
});

export const catalogVariant = defineType({
  name: "catalogVariant",
  title: "Merchandise variant",
  type: "object",
  fields: [
    defineField({name: "label", title: "Option name", type: "string", validation: (rule) => rule.required()}),
    defineField({name: "sku", title: "SKU", type: "string",
      description: "Use uppercase letters, numbers, hyphens or underscores.",
      validation: (rule) => rule.required().custom((value) => validSku(value) || "Enter a valid SKU.")}),
    defineField({name: "price", title: "Price override", type: "catalogPrice"}),
    defineField({name: "availability", title: "Availability override", type: "string",
      options: {list: [...availabilityStates]}})
  ],
  preview: {select: {title: "label", subtitle: "sku"}}
});
