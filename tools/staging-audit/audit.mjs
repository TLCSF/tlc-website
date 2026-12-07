import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { readCatalog } from "../../lib/catalog/read.ts";
import { fixtures, sanityProbe, hasPrivateAnonymousEvidence, isVerifiedPrivateAcl } from "./sanity-privacy.mjs";
import { disabledPaths, staffDisabledPaths, assertPrototypeSource, assertStudioSource } from "./prototype-disabled.mjs";
import { origin, baseline, production, stagingHosts, validGenerated, findings, protectedPaths } from "./core.mjs";

const { values: opts } = parseArgs({ options: {
  assignment: { type: "string", default: "08" },
  sha: { type: "string", default: baseline },
  browser: { type: "boolean" },
  "member-usability": { type: "boolean" },
  "login-mode": { type: "string", default: "vercel-email" },
  "service-reads": { type: "boolean" },
  "sanity-private": { type: "boolean" },
  "catalog-fixtures": { type: "boolean" },
  "prototype-disabled": { type: "boolean" }
} });
assert.match(opts.assignment, /^[0-9]{1,4}$/);
assert.match(opts.sha, /^[a-f0-9]{40}$/);
assert.ok(["vercel-email", "regular-chrome"].includes(opts["login-mode"]));
const repo = "TLCSF/tlc-website";
const project = "tlc-website-preview";
const ref = "aqjtkfailcpopclublje";
const team = "tlcsf-s-projects";
const rows = [];
const checkedHosts = new Set(stagingHosts);
if (opts.sha === baseline) checkedHosts.add("tlc-website-preview-7yf7jgi2a-tlcsf-s-projects.vercel.app");
let deploymentId;
let githubDeploymentId;
let generated;
let verifiedRevision = false;
const api = (path, fields = {}) => JSON.parse(execFileSync("gh", [
  "api", "-X", "GET", path, ...Object.entries(fields).flatMap(([k, v]) => ["-f", `${k}=${v}`])
], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20_000 }));
const request = (url, options = {}) => fetch(url, {
  redirect: "manual", signal: AbortSignal.timeout(15_000), ...options
});
function note(name, status, detail) { rows.push({ name, status, detail }); }
async function check(name, fn) {
  try {
    const detail = await fn();
    note(name, "passed", detail);
    return true;
  } catch (err) {
    // Never emit provider errors, stack traces, assertion values, or response bodies.
    const browserDetail = typeof err?.auditDetail === "string" &&
      /^[A-Za-z0-9 ,:/_.()%-]{1,300}$/.test(err.auditDetail) ? err.auditDetail : null;
    const safe = err?.code === "ERR_ASSERTION" && typeof err.actual === "boolean" &&
      err.expected === true && /^[A-Za-z0-9 ,:/_.-]{1,160}$/.test(err.message) ? err.message : null;
    note(name, "failed", browserDetail || safe || (err?.code === "ERR_ASSERTION" ? "Assertion did not match" : "Request or tool failed"));
    return false;
  }
}

verifiedRevision = await check("GitHub staging and live revisions", () => {
  const staging = api(`repos/${repo}/git/ref/heads/staging`).object.sha;
  const main = api(`repos/${repo}/git/ref/heads/main`).object.sha;
  assert.equal(staging, opts.sha);
  assert.equal(main, production);
  return "staging matches the requested SHA; main matches the live baseline";
});
const verifiedDeployment = await check("Vercel deployment via GitHub integration", () => {
  const rows = api(`repos/${repo}/deployments`, { environment: `Production – ${project}`, per_page: 20 });
  assert.equal(rows[0]?.sha, opts.sha);
  const deployment = rows[0];
  assert.ok(Number.isSafeInteger(deployment.id));
  githubDeploymentId = deployment.id;
  const successes = api(`repos/${repo}/deployments/${githubDeploymentId}/statuses`);
  assert.equal(successes[0]?.state, "success");
  const url = new URL(successes[0].environment_url);
  assert.ok(validGenerated(url));
  generated = url.origin;
  checkedHosts.add(url.hostname);
  const statuses = api(`repos/${repo}/commits/${opts.sha}/status`).statuses;
  const entry = statuses.find(({ context }) => context === `Vercel – ${project}`);
  if (entry?.state === "success") {
    const url = new URL(entry.target_url);
    const path = url.pathname.match(/^\/tlcsf-s-projects\/tlc-website-preview\/([a-zA-Z0-9]+)$/);
    if (url.origin === "https://vercel.com" && path) deploymentId = "dpl_" + path[1];
  }
  return "Latest staging-project Production deployment completed at the expected SHA";
});
await check("Live Vercel revision and public homepage", async () => {
  const live = api(`repos/${repo}/deployments`, { environment: "Production – tlc-website", per_page: 1 });
  assert.equal(live[0]?.sha, production);
  assert.equal(api(`repos/${repo}/deployments/${live[0].id}/statuses`)[0]?.state, "success");
  const response = await request("https://thelivingchurchsf.com/");
  assert.equal(response.status, 200);
  const hash = createHash("sha256").update(Buffer.from(await response.arrayBuffer())).digest("hex");
  return `Live revision unchanged and homepage HTTP 200; content SHA-256 ${hash}`;
});

const vercelKey = opts["service-reads"] ? process.env.TLC_AUDIT_VERCEL_TOKEN : null;
const supabaseKey = opts["service-reads"] ? process.env.TLC_AUDIT_SUPABASE_TOKEN : null;
let runtimeErrors = null;
let serverEvidence = "Server-side destinations require aggregate logs or approved tracing.";
let socketEvents = null;
let protectionVerified = true;
if (vercelKey && deploymentId) {
  const readVercel = async (path) => {
    const url = new URL(path, "https://api.vercel.com");
    assert.equal(url.origin, "https://api.vercel.com");
    url.searchParams.set("slug", team);
    const response = await request(url, { headers: { Authorization: `Bearer ${vercelKey}` } });
    assert.ok(response.ok);
    return response.json();
  };
  protectionVerified = await check("Vercel deployment identity and assigned hostnames", async () => {
    const record = await readVercel(`/v13/deployments/${deploymentId}`);
    assert.equal(record.id, deploymentId);
    assert.equal(record.name, project);
    assert.equal(record.target, "production");
    assert.equal(record.readyState, "READY");
    assert.equal(record.gitSource?.ref ?? record.meta?.githubCommitRef, "staging");
    assert.equal(record.gitSource?.sha ?? record.meta?.githubCommitSha, opts.sha);
    const aliases = record.alias?.map((alias) => typeof alias === "string" ? alias : alias.alias) ?? [];
    for (const host of aliases) {
      const url = new URL(`https://${host}`);
      assert.ok(stagingHosts.includes(url.hostname) || validGenerated(url));
      checkedHosts.add(url.hostname);
    }
    return "Ready, staging branch, exact SHA, Production target, and staging-only aliases";
  });
  const bindings = await check("Vercel protection and staging variable metadata", async () => {
    const config = await readVercel(`/v9/projects/${project}`);
    assert.equal(config.name, project);
    assert.equal(config.ssoProtection?.deploymentType, "all");
    const response = await readVercel(`/v10/projects/${project}/env`);
    const envs = response.envs;
    const required = ["SANITY_API_READ_TOKEN", "NEXT_PUBLIC_SANITY_PROJECT_ID",
      "NEXT_PUBLIC_SANITY_DATASET", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SITE_URL", "MENU_OPEN_FOR_CLIENT_REVIEW"];
    for (const name of required) {
      const entries = envs.filter((e) => e.key === name && [e.target].flat().includes("production"));
      assert.equal(entries.length, 1);
      if (name === "SANITY_API_READ_TOKEN") {
        assert.ok(["sensitive", "secret", "encrypted"].includes(entries[0].type));
        assert.deepEqual([entries[0].target].flat(), ["production"]);
        assert.ok(!envs.some((e) => e.key === name && [e.target].flat().includes("preview")));
      }
    }
    assert.ok(!envs.some((e) => /^(SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|SANITY_API_WRITE_TOKEN|RESEND_API_KEY|(?:NEXT_PUBLIC_)?SMARTWAIVER_.*)$/.test(e.key)));
    return "All Deployments protection and seven expected Production bindings, no privileged integration variables";
  });
  protectionVerified &&= bindings;
  await check("Vercel runtime log summary", () => {
    // Use the CLI's deployment-scoped request view and emit only numeric summaries.
    const cliHome = mkdtempSync(join(tmpdir(), "tlc-audit-vercel-"));
    let raw;
    try {
      raw = execFileSync(fileURLToPath(new URL("./node_modules/.bin/vercel", import.meta.url)), [
        "--global-config", cliHome, "logs", "--deployment", generated, "--scope", team,
        "--since", "1h", "--limit", "100", "--json"
      ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 45_000,
        cwd: cliHome, env: { ...process.env, VERCEL_TOKEN: vercelKey } });
    } finally {
      rmSync(cliHome, { recursive: true, force: true });
    }
    const lines = raw.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line));
    const records = lines.flat().filter((r) => r.type !== "summary");
    assert.ok(records.length > 0, "No Vercel runtime records in this window");
    runtimeErrors = records.filter((r) => Number(r.statusCode ?? r.status) >= 500).length;
    socketEvents = records.filter((r) => JSON.stringify(r).includes("UND_ERR_SOCKET")).length;
    assert.equal(runtimeErrors, 0);
    return `${records.length} returned records, ${runtimeErrors} HTTP 5xx, ${socketEvents} socket events (CLI result window)`;
  });
} else {
  note("Vercel full alias/settings and runtime logs", "blocked", "No authorized Vercel service-read credential was supplied");
}

let prototypeSourceVerified = true;
let staffRoutes = [];
if (opts["prototype-disabled"]) {
  const git = (args) => execFileSync("git", args, {
    cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"], timeout: 10000
  });
  let files;
  const readFile = (path) => files.has(path) ? git(["show", `${opts.sha}:${path}`]) : undefined;
  prototypeSourceVerified = await check("Read-only hosted submission guard", () => {
    assert.ok(verifiedRevision && verifiedDeployment, "Expected verified hosted source revision");
    files = new Set(git(["ls-tree", "-r", "--name-only", opts.sha]).trim().split("\n"));
    if (files.has("app/(site)/(member)/admin/test-orders/page.tsx")) staffRoutes = staffDisabledPaths;
    if (files.has("app/(site)/(member)/admin/test-deliveries/page.tsx")) staffRoutes = [...staffRoutes,
      "/admin/test-deliveries", "/admin/test-deliveries/00000000-0000-4000-8000-000000000000"];
    return assertPrototypeSource(readFile);
  });
  const studioVerified = await check("Hosted Studio creation and publishing source", () => {
    assert.ok(files, "Expected verified hosted source revision");
    assertStudioSource(readFile);
    return "Catalog creation and publication gates remain present at the deployed revision";
  });
  prototypeSourceVerified &&= studioVerified;
}
const signedOutPaths = ["/", ...protectedPaths, ...(opts["prototype-disabled"] ? [...disabledPaths, ...staffRoutes] : [])];
let allGated = true;
for (const host of checkedHosts) {
  const gated = await check(`Vercel signed-out protection: ${host}`, async () => {
    for (const path of signedOutPaths) {
      for (const headers of [{}, { RSC: "1" }]) {
        const response = await request(`https://${host}${path}`, { headers });
        const destination = new URL(response.headers.get("location") ?? "", `https://${host}`);
        assert.equal(response.status, 302);
        assert.equal(destination.origin, "https://vercel.com");
        assert.ok(destination.pathname.startsWith("/sso-api"));
        assert.deepEqual(findings(await response.text(), null), []);
      }
    }
    return `${signedOutPaths.length * 2} HTML/RSC requests redirected to Vercel Authentication without protected markers`;
  });
  allGated &&= gated;
}

const sanityWorkspace = join(homedir(), "tlc-sanity-staging");
const sanityConfig = join(sanityWorkspace, "sanity.cli.js");
const sanityCli = fileURLToPath(new URL("../../node_modules/sanity/bin/sanity", import.meta.url));
const sanityCliRead = (args) => JSON.parse(execFileSync(process.execPath, [sanityCli, ...args], {
  cwd: sanityWorkspace, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20_000,
  env: { ...process.env, TLC_AUDIT_SANITY_VIEWER_TOKEN: "", SANITY_TELEMETRY_DISABLED: "1" }
}));
let acl;
let privacyVerified = true;
if (opts["sanity-private"]) {
  const metadata = await check("Authenticated Sanity staging ACL", () => {
    acl = sanityCliRead(["exec", fileURLToPath(new URL("./sanity-acl.mjs", import.meta.url)), "--with-user-token"]);
    assert.ok(isVerifiedPrivateAcl(acl), "Expected verified private staging dataset bindings");
    return "Authenticated metadata confirms rlq7se1n/staging is private";
  });
  const anonymous = await check("Anonymous Sanity private dataset comparison", async () => {
    const [query, count, doc] = await Promise.all(["query", "count", "doc"].map((kind) => sanityProbe(request, kind)));
    for (const result of [query, count, doc]) {
      assert.ok(result.outcome === "success", `Anonymous Sanity returned ${result.outcome}`);
    }
    assert.ok(hasPrivateAnonymousEvidence(acl, query, count, doc),
      "Expected empty anonymous query, zero count and permission omissions for all fixture IDs");
    return "Query returned zero fixtures and zero total documents; Doc omitted every fixture for permission";
  });
  privacyVerified = metadata && anonymous;
} else {
  for (const kind of ["query", "doc"]) {
    await check(`Anonymous Sanity ${kind} privacy`, async () => {
      const result = await sanityProbe(request, kind);
      assert.ok(result.outcome === "success", `Expected a public empty response, received ${result.outcome}`);
      assert.ok(result.ids.length === 0, "Anonymous response included documents");
      return "Public dataset returned zero restricted fixture documents";
    });
  }
}
const viewer = process.env.TLC_AUDIT_SANITY_VIEWER_TOKEN;
if (opts["sanity-private"] || viewer !== undefined) {
  if (viewer === undefined) {
    note("Sanity Viewer fixture access", "blocked", "Existing staging Viewer token was not supplied");
    privacyVerified = false;
  }
  else for (const kind of ["query", "doc"]) {
    const passed = await check(`Sanity Viewer ${kind} fixture access`, async () => {
      const result = await sanityProbe(request, kind, viewer);
      assert.ok(result.outcome === "success", `Expected Viewer access, received ${result.outcome}`);
      assert.deepEqual(result.ids, [...fixtures].sort());
      if (kind === "doc") assert.equal(result.omissionCount, 0);
      return "Viewer read all three approved synthetic identities";
    });
    privacyVerified &&= passed;
  }
}
if (existsSync(sanityConfig)) {
  const selected = await check("Authenticated Sanity staging fixture selection", async () => {
    const config = readFileSync(sanityConfig, "utf8");
    assert.match(config, /^\s*module\.exports\s*=\s*\{\s*api:\s*\{\s*projectId:\s*"rlq7se1n"\s*,\s*dataset:\s*"staging"\s*\}\s*\}\s*;?\s*$/);
    const source = readFileSync(new URL("../../lib/cms.ts", import.meta.url), "utf8");
    const query = source.split("export async function getMemberMenuProducts()")[1]?.match(/query:\s*'([^'\n]+)'/)?.[1];
    assert.ok(query, "Expected the application catalog query");
    const rows = sanityCliRead(["documents", "query", query, "--api-version", "2026-06-15"]);
    const result = await readCatalog(true, async () => ({ ok: true, data: rows }), () => {
      assert.fail("Application catalog rejected a fixture");
    });
    assert.equal(result.status, "success");
    assert.deepEqual(result.products.map(({ id }) => id).sort(),
      ["tlcStagingFixture.notebook", "tlcStagingFixture.tote"]);
    if (opts["catalog-fixtures"]) {
      const [notebook, tote] = result.products;
      assert.equal(notebook.images.length, 2);
      assert.equal(notebook.price, "$6.00");
      assert.equal(notebook.availability, "available");
      assert.equal(tote.images.length, 1);
      assert.equal(tote.price, "$12.00");
      assert.equal(tote.availability, "unavailable");
      assert.deepEqual(tote.variants, ["Natural", "Blue"]);
    }
    return "Application query and catalog projection returned exactly the notebook and tote";
  });
  privacyVerified &&= selected;
} else {
  if (opts["sanity-private"]) privacyVerified = false;
  note("Authenticated Sanity staging fixture selection", "blocked", "Verified staging-only Sanity CLI workspace unavailable");
}

if (supabaseKey) {
  await check("Supabase staging Gateway and Postgres aggregate", async () => {
    const query = `select source,count() as events,countIf(toInt32OrZero(toString(log_attributes['response.status_code'])) >= 500) as http_5xx,countIf(event_message like '%42P17%' or event_message like '%3F000%') as sql_errors from logs where source in ('edge_logs','postgres_logs') group by source limit 10`;
    const url = new URL(`https://api.supabase.com/v1/projects/${ref}/analytics/endpoints/logs`);
    url.searchParams.set("sql", query);
    url.searchParams.set("iso_timestamp_start", new Date(Date.now() - 3_600_000).toISOString());
    url.searchParams.set("iso_timestamp_end", new Date().toISOString());
    const response = await request(url, { headers: { Authorization: `Bearer ${supabaseKey}` } });
    assert.ok(response.ok);
    const { result } = await response.json();
    assert.ok(Array.isArray(result) && result.some((r) => r.source === "edge_logs"));
    assert.ok(result.every((r) => Number(r.http_5xx) === 0 && Number(r.sql_errors) === 0));
    serverEvidence = "Staging Gateway/Postgres aggregate verified. Browser fixtures corroborate Sanity when the browser lane passes.";
    return `${result.reduce((total, r) => total + Number(r.events), 0)} staging events; zero matching errors`;
  });
} else {
  note("Supabase staging runtime log aggregate", "blocked", "No authorized Supabase service-read credential was supplied");
}

if (opts.browser && verifiedRevision && verifiedDeployment && protectionVerified && allGated && privacyVerified && prototypeSourceVerified) {
  let password = "";
  for await (const buffer of process.stdin) password += buffer;
  password = password.replace(/\r?\n$/, "");
  if (!password || /[\r\n]/.test(password)) note("Authenticated browser suite", "blocked", "Fixture password must arrive through one private stdin line");
  else {
    try {
      const { browserAudit } = await import("./browser.mjs");
      await browserAudit(check, password, opts["login-mode"], opts["member-usability"], opts["catalog-fixtures"], opts["prototype-disabled"], staffRoutes);
    } catch {
      note("Authenticated browser suite", "blocked", "Chrome launch or normal Vercel sign-in did not complete");
    }
  }
} else {
  note("Authenticated browser suite", opts.browser ? "blocked" : "skipped",
    opts.browser ? "Revision, deployment or anonymous protection preflight failed" : "Run the attended browser lane with the synthetic fixture password");
}
note("Physical-device acceptance", "skipped", "Mobile emulation does not replace a real phone");
const totals = Object.fromEntries(["passed", "failed", "skipped", "blocked"].map((status) => [
  status, rows.filter((row) => row.status === status).length
]));
console.log(JSON.stringify({
  assignment: opts.assignment, environment: "isolated staging", testedAt: new Date().toISOString(),
  branch: "staging", expectedCommit: opts.sha, verifiedRevision, deploymentId, githubDeploymentId, generated,
  results: totals, assertions: rows, runtime: { vercelHttp5xx: runtimeErrors, vercelSocketEvents: socketEvents },
  securityFindings: rows.filter(({ status }) => status === "failed").map(({ name }) => name),
  unresolved: rows.filter(({ status }) => ["blocked", "skipped"].includes(status)).map(({ name }) => name),
  serverEvidence, recommendation: totals.failed ? "Hold for failed assertions" :
    totals.blocked || totals.skipped ? "Partial evidence; review unresolved checks before release" :
      "Staging evidence complete; release authorization remains separate"
}, null, 2));
if (totals.failed) process.exitCode = 1;
