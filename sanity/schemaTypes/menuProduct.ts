import { defineField, defineType } from "sanity";
import { merchandiseFields } from "./merchandiseFields";

const displayCategories = [
  "Mushrooms",
  "Exotics",
  "Gummies",
  "Chocolate",
  "Tinctures",
  "Microdose",
  "Capsules",
  "Tablets",
  "Beverages",
  "Miscellaneous"
];

export const menuProduct = defineType({
  name: "menuProduct",
  title: "Sacrament Menu Products",
  type: "document",
  preview: { select: { title: "title", media: "gallery.0", legacyMedia: "image", availability: "availability" },
    prepare: ({title, media, legacyMedia, availability}) => ({title, media: media ?? legacyMedia, subtitle: availability}) },
  fields: [
    defineField({ name: "title", title: "Product name", type: "string", validation: (Rule) => Rule.required() }),
    ...merchandiseFields,
    defineField({ name: "slug", title: "URL", type: "slug", options: { source: "title" } }),
    defineField({
      name: "category",
      title: "Sacrament menu type",
      type: "string",
      options: { list: ["Sacrament", "Education", "Community", "Support"] },
      initialValue: "Sacrament"
    }),
    defineField({
      name: "displayCategory",
      title: "Display category",
      description: "The visible sacrament menu grouping shown to members, such as Mushrooms, Exotics, Gummies, or Chocolate.",
      type: "string",
      options: { list: displayCategories }
    }),
    defineField({
      name: "additionalDisplayCategories",
      title: "Additional display categories",
      description: "Optional additional menu sections where this product should also appear.",
      type: "array",
      of: [{ type: "string", options: { list: displayCategories } }],
      validation: (Rule) => Rule.unique()
    }),
    defineField({ name: "price", title: "Price", type: "string" }),
    defineField({ name: "description", title: "Description", type: "text" }),
    defineField({
      name: "servingDetails",
      title: "Serving details",
      description: "Optional short details such as total grams, number of pieces, or capsule count.",
      type: "string"
    }),
    defineField({
      name: "variants",
      title: "Flavors / variants",
      type: "array",
      of: [{ type: "string" }]
    }),
    defineField({
      name: "image",
      title: "Image",
      type: "image",
      fields: [{ name: "alt", title: "Alt text", type: "string" }]
    }),
    defineField({
      name: "sourceImageUrl",
      title: "Source image URL",
      description: "Original image URL from the previous website, kept for migration reference.",
      type: "url",
      readOnly: true
    }),
    defineField({ name: "featured", title: "Featured", type: "boolean", initialValue: false }),
    defineField({ name: "memberOnly", title: "Member only", type: "boolean", initialValue: true }),
    defineField({ name: "published", title: "Published", type: "boolean", initialValue: true }),
    defineField({ name: "sortOrder", title: "Sort order", type: "number", initialValue: 0 }),
    defineField({ name: "notesForStaff", title: "Staff notes", type: "text" })
  ]
});
