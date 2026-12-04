import { sanityFetch } from "@/sanity/lib/client";
import type { PortableTextBlock } from "@portabletext/react";

export type CmsEvent = {
  title: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  imageUrl?: string;
  imageAlt?: string;
  description?: string;
  registrationLink?: string;
  membersOnly?: boolean;
};

export type CmsFaq = {
  question: string;
  answer: string;
  category?: string;
};

export type CmsBlogPost = {
  title: string;
  slug: string;
  category?: string;
  publishedAt?: string;
  excerpt?: string;
  featured?: boolean;
  imageUrl?: string;
  imageAlt?: string;
  body?: PortableTextBlock[];
  seoTitle?: string;
  seoDescription?: string;
};

export async function getPublishedEvents() {
  const result = await sanityFetch<CmsEvent[]>({
    operation: "events",
    query:
      '*[_type == "event" && published == true] | order(date asc) {title, date, startTime, endTime, location, "imageUrl": image.asset->url, "imageAlt": image.alt, description, registrationLink, membersOnly}'
  });
  return result.ok ? result.data : null;
}

export async function getPublishedFaqs() {
  const result = await sanityFetch<CmsFaq[]>({
    operation: "faqs",
    query:
      '*[_type == "faq" && published == true] | order(sortOrder asc) {question, answer, category}'
  });
  return result.ok ? result.data : null;
}

export async function getMemberMenuProducts() {
  return sanityFetch<unknown>({
    operation: "member_menu",
    privateRead: true,
    query:
      '*[_type == "menuProduct" && published == true && memberOnly == true] | order(sortOrder asc, _id asc) {"id": _id, title, published, memberOnly, catalogKind, catalogVisible, allowUnpriced, sortOrder, category, displayCategory, additionalDisplayCategories, price, description, servingDetails, variants, "imageUrl": image.asset->url, "imageAlt": image.alt, "primaryCategory": primaryCategory->{"id": _id, title, "order": sortOrder}, "merchandiseCategories": merchandiseCategories[]->{"id": _id, title, "order": sortOrder}, basePrice{amountMinor, currency}, availability, "gallery": gallery[]{"url": asset->url, alt}, "merchandiseVariants": merchandiseVariants[]{"id": _key, label, sku, price{amountMinor, currency}, availability}}'
  });
}

export async function getPublishedBlogPosts() {
  const result = await sanityFetch<CmsBlogPost[]>({
    operation: "blog_posts",
    query:
      '*[_type == "blogPost" && published == true] | order(publishedAt desc) {title, "slug": slug.current, category, publishedAt, excerpt, featured, "imageUrl": featuredImage.asset->url, "imageAlt": featuredImage.alt, seoTitle, seoDescription}'
  });
  return result.ok ? result.data : null;
}

export async function getPublishedBlogPost(slug: string) {
  const result = await sanityFetch<CmsBlogPost | null>({
    operation: "blog_post",
    query:
      '*[_type == "blogPost" && published == true && slug.current == $slug][0] {title, "slug": slug.current, category, publishedAt, excerpt, featured, "imageUrl": featuredImage.asset->url, "imageAlt": featuredImage.alt, body, seoTitle, seoDescription}',
    params: { slug }
  });
  return result.ok ? result.data : null;
}
