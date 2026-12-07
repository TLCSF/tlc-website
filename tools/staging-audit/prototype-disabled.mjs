import assert from "node:assert/strict";
import { findings, origin } from "./core.mjs";

const actionPath = "app/(site)/(member)/merchandise/actions.ts";
const gatePath = "lib/orders/environment.ts";
const accessPath = "lib/orders/access.ts";
const dbPath = "lib/orders/db.ts";
export const disabledPaths = [
  "/merchandise", "/merchandise/tlc-staging-grid-notebook", "/merchandise/tlc-staging-canvas-tote",
  "/merchandise/image/notebook-cover", "/merchandise/cart", "/merchandise/review",
  "/account/test-orders", "/account/test-orders/00000000-0000-4000-8000-000000000000"
];

export const staffDisabledPaths = ["/admin/test-orders",
  "/admin/test-orders/00000000-0000-4000-8000-000000000000", "/admin/test-activity"];

export function assertPrototypeSource(readFile) {
  const actions = readFile(actionPath);
  const gate = readFile(gatePath);
  const access = readFile(accessPath);
  const db = readFile(dbPath);
  if ([actions, gate, access, db].every(source => source === undefined)) return "Prototype submission action is absent at the tested revision";
  assert.ok(actions && gate && access && db, "Incomplete prototype source boundary");
  assert.match(gate, /env\.TLC_ORDER_PROTOTYPE !== "local" \|\| env\.VERCEL \|\| env\.VERCEL_ENV \|\| env\.VERCEL_URL/);
  assert.match(gate, /127\\\.0\\\.0\\\.1\|localhost/);
  assert.match(access, /if \(!localPrototypeEnvironment\(process\.env\)\) return null/);
  assert.match(access, /!isPrototypeIdentity\(profile\.id, profile\.email\) \|\| !isActiveMember\(profile\)/);
  assert.match(actions, /export async function submitPrototypeOrder[^\n]+\n  const member = await getPrototypeMember\(\);\n  if \(!member\) return/);
  assert.match(db, /if \(!env\) throw new Error\("Prototype database is disabled\."\)/);
  assert.ok(
    /"-h", env\.socket, "-p", env\.port, "-U", "prototype_app", "-d", "tlc_prototype"/.test(db) ||
    /"-h", env\.socket, "-p", env\.port,\s+\.\.\.\(staffRead \? \["-U", "prototype_staff_app"\] : \["-U", "prototype_app"\]\), "-d", "tlc_prototype"/.test(db),
    "Expected the prototype Unix-socket database and explicit local roles"
  );
  return "Deployment source denies Vercel runtime before the submission can reach the local database";
}

export function assertStudioSource(readFile) {
  const config = readFile("sanity.config.ts");
  const actions = readFile("sanity/catalog-actions.ts");
  assert.match(readFile("sanity/structure.ts"), /\["menuProduct", "catalogCategory"\]\.includes\(type\)/);
  assert.match(config, /newDocumentOptions: .*filter\(\(\{templateId\}\) => !catalogDocumentType\(templateId\)\)/);
  assert.match(config, /actions: .*catalogActions\(actions, schemaType, versionType\)/);
  assert.match(actions, /schemaType !== "menuProduct" \|\| !\["draft", "published"\]/);
  assert.match(actions, /document\.catalogKind == null/);
  assert.match(actions, /allowsLegacyPublication\(props\.id, \[props\.draft, props\.published, props\.version\]\) \? result : null/);
}

// React Flight encodes errors as <hex row ID>:E<JSON>. A digest in a
// model row or ordinary text is not evidence that the route failed closed.
function hasStreamedNotFound(body) {
  const errors = body.split(/\r?\n/).filter(line => /^[a-f0-9]+:E/.test(line));
  if (errors.length !== 1) return false;
  try {
    return JSON.parse(errors[0].slice(errors[0].indexOf(":E") + 2))?.digest === "NEXT_HTTP_ERROR_FALLBACK;404";
  } catch {
    return false;
  }
}

export function assertDisabledResponse({ path, role, status, location, body, rsc, contentType, cacheControl }) {
  if (status === 200) {
    assert.ok(rsc && !location && /^text\/x-component(?:\s*;|$)/i.test(contentType ?? "") &&
      hasStreamedNotFound(body), "Prototype route returned a successful response without a streamed RSC 404");
    const directives = new Set((cacheControl ?? "").split(",").map(value => value.trim().toLowerCase()));
    assert.ok(directives.has("private") && directives.has("no-store") && !directives.has("public"),
      "Streamed prototype denial must be private and no-store");
  } else if (status !== 404) {
    assert.ok(!role && path.startsWith("/account/test-orders") && [302, 303, 307, 308].includes(status) && location,
      "Prototype route must be unavailable");
    const redirect = new URL(location, origin);
    assert.equal(redirect.origin, origin);
    assert.equal(redirect.pathname, "/login");
    assert.equal(redirect.searchParams.get("next"), path);
  }
  assert.deepEqual(findings(body, role), []);
  assert.doesNotMatch(body, /Submit test order|Test order recorded|Browse test merchandise|Find receipt|Find delivery|Advance simulation|Retry simulation|No test orders yet|No test activity on this page|tlcStagingFixture\.(?:notebook|tote)/);
}
