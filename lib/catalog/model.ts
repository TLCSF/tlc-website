export const availabilityStates = ["available", "unavailable", "unknown"] as const;
export type Availability = typeof availabilityStates[number];

export type CatalogImage = { url: string; alt: string };
export type CatalogPrice = { amountMinor: number; currency: "USD" };
export type CatalogVariant = {
  id: string;
  sku: string;
  label: string;
  price?: CatalogPrice;
  availability?: Availability;
};

export type CatalogCategory = { id: string; title: string; order: number };
export type CatalogProduct = {
  id: string;
  title: string;
  categories?: CatalogCategory[];
  category?: string;
  displayCategory?: string;
  additionalDisplayCategories?: string[];
  price?: string;
  description?: string;
  servingDetails?: string;
  variants?: string[];
  images: CatalogImage[];
  availability?: Availability;
};

export function nonblank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function validSku(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(value);
}

export function validPrice(value: unknown): value is CatalogPrice {
  if (!value || typeof value !== "object") return false;
  const price = value as Partial<CatalogPrice>;
  return typeof price.amountMinor === "number" && Number.isSafeInteger(price.amountMinor) &&
    price.amountMinor >= 0 && price.currency === "USD";
}

export function validOrder(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function validAvailability(value: unknown): value is Availability {
  return availabilityStates.some((state) => state === value);
}

export function validSanityImage(value: unknown): value is CatalogImage {
  if (!value || typeof value !== "object") return false;
  const image = value as Partial<CatalogImage>;
  if (!nonblank(image.url) || !nonblank(image.alt)) return false;
  try {
    const url = new URL(image.url);
    return url.origin === "https://cdn.sanity.io" && url.pathname.startsWith("/images/") &&
      !url.username && !url.password;
  } catch {
    return false;
  }
}

export function canAccessCatalogStudio(profile: {
  role?: string | null;
  approval?: string | null;
} | null): boolean {
  return profile?.approval === "approved" && (profile.role === "staff" || profile.role === "admin");
}
