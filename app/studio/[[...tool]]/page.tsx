import { sanityConfiguration } from "@/sanity/env";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/server";
import { canAccessCatalogStudio } from "@/lib/catalog/model";
import { Studio } from "./studio";

export const dynamic = "force-dynamic";

export default async function StudioPage() {
  if (!canAccessCatalogStudio(await getCurrentProfile())) redirect("/account");
  if (!sanityConfiguration.ok) {
    return <main className="p-6"><h1>Studio is temporarily unavailable</h1></main>;
  }
  return <Studio config={sanityConfiguration.config} />;
}
