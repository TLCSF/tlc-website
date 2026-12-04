import "server-only";
import { type ResponseCookie } from "next/dist/compiled/@edge-runtime/cookies";
import { unstable_noStore as noStore } from "next/cache";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local."
    );
  }

  return { url, key };
}

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, key } = getSupabaseEnv();

  return createServerClient(
    url,
    key,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: {
            name: string;
            value: string;
            options: Partial<ResponseCookie>;
          }[]
        ) {
          cookiesToSet.forEach(({ name, value, options }) => {
            try {
              cookieStore.set(name, value, options);
            } catch {
              // Server Components cannot always write refreshed auth cookies.
            }
          });
        }
      }
    }
  );
}

export async function getCurrentProfile() {
  noStore();

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("id, email, role, approval, waiver")
    .eq("id", user.id)
    .maybeSingle();

  if (data) return data;

  return {
    id: user.id,
    email: user.email || "",
    role: "member_pending",
    approval: "pending",
    waiver: "not_started",
    updated_at: null
  };
}

export function isActiveMember(profile: {
  role?: string | null;
  approval?: string | null;
  waiver?: string | null;
} | null) {
  if (!profile) return false;
  const hasRole = ["member_active", "staff", "admin"].includes(
    profile.role || ""
  );
  const waiverAccepted = ["completed", "legacy_verified"].includes(
    profile.waiver || ""
  );
  return hasRole && profile.approval === "approved" && waiverAccepted;
}

export async function getStaffLookupClient() {
  noStore();

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return null;

  const { data: allowed, error: permissionError } = await supabase.rpc("can_lookup_members");
  return !permissionError && allowed === true ? supabase : null;
}
