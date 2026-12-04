import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getPrototypeMember } from "@/lib/orders/access";

export const dynamic = "force-dynamic";

export async function GET(_: Request, {params}: {params: Promise<{name: string}>}) {
  const headers = {"Cache-Control": "private, no-store"};
  const {name} = await params;
  if (!["notebook-cover","notebook-grid","canvas-tote"].includes(name) || !await getPrototypeMember()) {
    return new Response(null, {status:404, headers});
  }
  const image = await readFile(join(process.cwd(), "lib", "orders", "images", name + ".png"));
  return new Response(new Uint8Array(image), {headers: {...headers, "Content-Type": "image/png"}});
}
