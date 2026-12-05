import Link from "next/link";
import { MemberShell } from "@/components/member-shell";

export function StaffWorkspace({ title, children }: { title: string; children: React.ReactNode }) {
  return <MemberShell title={title} allowPending>
    <p className="mb-4 text-sm">
      <Link href="/admin" prefetch={false} className="underline">Staff operations</Link> · Local simulation
    </p>
    {children}
  </MemberShell>;
}

export function StaffPagination({ href, page, more }: { href: string; page: number; more: boolean }) {
  if (!page && !more) return null;
  return <nav aria-label="Pagination" className="mt-5 flex gap-4">
    {page > 0 && <Link className="p-2 underline" prefetch={false} href={`${href}?page=${page - 1}`}>Previous</Link>}
    {more && page < 49 && <Link className="p-2 underline" prefetch={false} href={`${href}?page=${page + 1}`}>Next</Link>}
  </nav>;
}

export function StaffTime({ value }: { value: string }) {
  const utc = new Date(value).toISOString();
  return <time dateTime={utc}>{utc.slice(0, 10)} {utc.slice(11, 16)} UTC</time>;
}
