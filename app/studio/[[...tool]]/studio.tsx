"use client";

import { NextStudio } from "next-sanity/studio";
import { createStudioConfig } from "@/sanity.config";
import type { SanityConfig } from "@/sanity/env";

export function Studio({ config }: { config: SanityConfig }) {
  return <NextStudio config={createStudioConfig(config)} />;
}
