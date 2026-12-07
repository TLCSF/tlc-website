import Link from "next/link";
import { redirect } from "next/navigation";
import { MemberShell } from "@/components/member-shell";
import { canAccessCatalogStudio } from "@/lib/catalog/model";
import { staffPrototypeActor, staffPrototypePermissions } from "@/lib/orders/staff";
import { localDeliveryEnabled } from "@/lib/delivery/access";
import { deliveryStaffPermissions } from "@/lib/delivery/staff";
import { getCurrentProfile, getStaffLookupClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function StaffOperationsPage() {
  if (!await getStaffLookupClient()) redirect("/account");
  const profile = await getCurrentProfile();
  const actor = await staffPrototypeActor();
  const permissions = actor ? await staffPrototypePermissions(actor).catch(() => null) : null;
  const delivery = actor && localDeliveryEnabled() ? await deliveryStaffPermissions(actor).catch(()=>null) : null;
  const links = [
    { label: "Member Search", href: "/admin/members", allowed: true },
    { label: "Catalog Studio", href: "/studio", allowed: canAccessCatalogStudio(profile) },
    { label: "Test Orders", href: "/admin/test-orders", allowed: permissions?.orders, local: true },
    { label: "Test Activity", href: "/admin/test-activity", allowed: permissions?.activity, local: true },
    { label: "Test Deliveries", href: "/admin/test-deliveries", allowed: delivery?.read, local: true }
  ];
  return <MemberShell title="Staff operations" allowPending>
    <nav aria-label="Staff tools" className="grid gap-4 sm:grid-cols-2">
      {links.filter(link => link.allowed).map(link =>
        <Link key={link.href} href={link.href} prefetch={false}
          className="rounded-lg border border-ink/15 bg-paper p-5 hover:border-moss">
          <span className="block font-serif text-2xl">{link.label}</span>
          {link.local && <span className="text-sm text-ink/75">Local simulation</span>}
        </Link>)}
    </nav>
  </MemberShell>;
}
