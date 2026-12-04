import { sanityConfiguration } from "@/sanity/env";
import { Studio } from "./studio";

export const dynamic = "force-dynamic";

export default function StudioPage() {
  if (!sanityConfiguration.ok) {
    return <main className="p-6"><h1>Studio is temporarily unavailable</h1></main>;
  }
  return <Studio config={sanityConfiguration.config} />;
}
