export const apiVersion = "2026-06-15";

const staging = { projectId: "rlq7se1n", dataset: "staging" };
const production = { projectId: "6oertjtu", dataset: "production" };
const liveHosts = new Set(["thelivingchurchsf.com", "www.thelivingchurchsf.com", "tlc-website.vercel.app"]);

export type SanityConfig = { projectId: string; dataset: string };
export type SanityConfigResult =
  | { ok: true; config: SanityConfig }
  | { ok: false; reason: "missing_configuration" | "invalid_configuration" | "environment_mismatch" };

export function resolveSanityConfig(input: {
  projectId?: string;
  dataset?: string;
  siteUrl?: string;
  vercelEnvironment?: string;
  deploymentHost?: string;
  productionHost?: string;
}): SanityConfigResult {
  const { projectId, dataset, siteUrl, vercelEnvironment, deploymentHost, productionHost } = input;
  if (!projectId || !dataset) return { ok: false, reason: "missing_configuration" };
  if (!/^[a-z0-9]+$/.test(projectId) || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(dataset)) {
    return { ok: false, reason: "invalid_configuration" };
  }

  const liveDeployment = vercelEnvironment === "production" &&
    (deploymentHost === "tlc-website.vercel.app" ||
      /^tlc-website-[a-z0-9]{9}-tlcsf-s-projects\.vercel\.app$/.test(deploymentHost ?? "")) &&
    (!productionHost || liveHosts.has(productionHost));
  const liveSite = !siteUrl || siteUrl === "https://thelivingchurchsf.com" ||
    siteUrl === "https://www.thelivingchurchsf.com";
  const expected = liveDeployment && liveSite ? production : staging;
  if ((liveDeployment && !liveSite) || projectId !== expected.projectId || dataset !== expected.dataset) {
    return { ok: false, reason: "environment_mismatch" };
  }
  return { ok: true, config: { projectId, dataset } };
}

export const sanityConfiguration = resolveSanityConfig({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET,
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  vercelEnvironment: process.env.VERCEL_ENV,
  deploymentHost: process.env.VERCEL_URL,
  productionHost: process.env.VERCEL_PROJECT_PRODUCTION_URL
});
