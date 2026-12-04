import Link from "next/link";
import type { ReactNode } from "react";

export const actionStyle = "inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-5 py-2 font-ui font-semibold text-paper hover:bg-moss disabled:cursor-not-allowed disabled:opacity-50";

export function PrototypeFrame({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-[65vh] bg-linen pb-16 text-ink">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <nav aria-label="Merchandise prototype" className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-ink/15 py-4 font-ui text-sm font-semibold">
          <Link href="/merchandise">Browse merchandise</Link>
          <Link href="/merchandise/cart">Cart</Link>
          <Link href="/account/test-orders">Test orders</Link>
          <span className="ml-auto text-ink/75">Local prototype</span>
        </nav>
        {children}
      </div>
    </main>
  );
}
