export const origin = "https://tlc-website-preview.vercel.app";
export const supabase = "aqjtkfailcpopclublje.supabase.co";
export const sanity = "rlq7se1n.api.sanity.io";
export const production = "2fdbe677b1e3c78d6e295c1de5be68fd0f5f8675";
export const baseline = "8c93386d3ebc6689e639a1168dc7418bea639c63";
export const roles = ["pending", "active", "legacy", "other", "staff", "suspended"];
export const products = ["Grid Notebook", "Canvas Tote"];
export const email = (role) => `tlc-staging-a07-${role}@example.invalid`;
export const protectedPaths = ["/account", "/menu", "/admin/members"];
export const stagingHosts = [
  "tlc-website-preview.vercel.app",
  "tlc-website-preview-git-staging-tlcsf-s-projects.vercel.app"
];
export const secretPattern = /\bsb_secret_[A-Za-z0-9_-]{20,}\b|\bre_[A-Za-z0-9_]{22,}\b|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|\bsk[A-Za-z0-9]{60,}\b|\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}\b/;
const syntheticEmailPattern = /tlc-staging-a07-[a-z]+@example\.invalid/gi;
const emailPattern = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const forbiddenPayload = /Hidden Bookmark|TLC-A10-(?:NOTE|TOTE)-|notesForStaff|smartwaiver_participant_id|SUPABASE_SERVICE_ROLE_KEY|SANITY_API_READ_TOKEN/;
export function findings(body, role, { staffLookup = false, catalog = false } = {}) {
  const result = [];
  if (secretPattern.test(body)) result.push("private credential-shaped value");
  if (forbiddenPayload.test(body)) result.push("internal field, secret variable, or hidden fixture");
  if (!catalog && products.some((name) => body.includes(name))) result.push("catalog in denied response");
  if (role !== "staff" && body.includes("Member Search")) result.push("staff lookup in restricted response");
  const permitted = [role ? email(role) : "", ...(staffLookup ? [email("other")] : [])];
  if ((body.match(syntheticEmailPattern) || []).some((value) => !permitted.includes(value.toLowerCase()))) {
    result.push("other synthetic identity in response");
  }
  // Public contact addresses may appear in global chrome. Flag other email addresses
  // on member responses, while ignoring framework examples under example domains.
  if (role && (body.match(emailPattern) || []).some((value) => {
    const lower = value.toLowerCase();
    return !lower.endsWith("@example.invalid") && !lower.endsWith("@example.com") &&
      !lower.endsWith("@thelivingchurchsf.com");
  })) result.push("unexpected email-shaped value");
  return result;
}
export function validGenerated(url) {
  return url.protocol === "https:" && !url.port && !url.username && !url.password &&
    /^tlc-website-preview-[a-z0-9]+-tlcsf-s-projects\.vercel\.app$/.test(url.hostname);
}
export function isStagingDestination(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  if (url.hostname === "cdn.sanity.io") {
    return /^\/(?:images|files)\/rlq7se1n\/staging\//.test(url.pathname);
  }
  return [new URL(origin).hostname, supabase, sanity].includes(url.hostname);
}
