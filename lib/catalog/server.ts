import "server-only";

import { getMemberMenuProducts } from "@/lib/cms";
import { getCurrentProfile, isActiveMember } from "@/lib/supabase/server";
import { readCatalog } from "./read";

export async function getMemberCatalog(profile: Awaited<ReturnType<typeof getCurrentProfile>>) {
  return readCatalog(isActiveMember(profile), getMemberMenuProducts,
    () => console.warn("[catalog] Invalid catalog record"));
}
