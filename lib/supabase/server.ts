import "server-only";
import { type ResponseCookie } from "next/dist/compiled/@edge-runtime/cookies";
import { unstable_noStore as noStore } from "next/cache";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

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

function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return null;

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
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

const currentProfileColumns = "email, role, approval, waiver";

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
    .select(currentProfileColumns)
    .eq("id", user.id)
    .maybeSingle();

  if (data) return data;

  const admin = createSupabaseAdminClient();
  if (admin) {
    const { data: adminProfile } = await admin
      .from("profiles")
      .select(currentProfileColumns)
      .eq("id", user.id)
      .maybeSingle();

    if (adminProfile) return adminProfile;
  }

  return {
    email: user.email || "",
    role: "member_pending",
    approval: "pending",
    waiver: "not_started"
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

export function isStaff(profile: { role?: string | null; approval?: string | null } | null) {
  return profile?.approval === "approved" && ["staff", "admin"].includes(profile.role || "");
}
