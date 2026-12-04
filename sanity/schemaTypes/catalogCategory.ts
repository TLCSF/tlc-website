import { defineField, defineType } from "sanity";

export const catalogCategory = defineType({
  name: "catalogCategory",
  title: "Merchandise category",
  type: "document",
  fields: [
    defineField({name: "title", title: "Category name", type: "string", validation: (rule) => rule.required().min(1)}),
    defineField({name: "sortOrder", title: "Display order", type: "number", initialValue: 0,
      validation: (rule) => rule.required().integer()})
  ],
  preview: {select: {title: "title", subtitle: "sortOrder"}}
});
