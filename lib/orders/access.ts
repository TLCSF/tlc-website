import "server-only";
import { unstable_noStore as noStore } from "next/cache";
import { notFound } from "next/navigation";
import { getCurrentProfile, isActiveMember } from "@/lib/supabase/server";
import { isPrototypeIdentity, localPrototypeEnvironment } from "./environment";

export async function getPrototypeMember() {
  noStore();
  if (!localPrototypeEnvironment(process.env)) return null;
  const profile = await getCurrentProfile();
  if (!profile || !isPrototypeIdentity(profile.id, profile.email) || !isActiveMember(profile)) return null;
  return profile.id;
}

export async function requirePrototypeMember() {
  const member = await getPrototypeMember();
  if (!member) notFound();
  return member;
}
