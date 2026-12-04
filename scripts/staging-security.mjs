import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://aqjtkfailcpopclublje.supabase.co";
const siteUrl = "https://tlc-website-preview.vercel.app";
const sanityQueryUrl = "https://rlq7se1n.api.sanity.io/v2026-06-15/data/query/staging";
const prefix = "tlc-staging-a07-";
const fixtures = {
  pending: ["member_pending", "pending", "not_started"],
  active: ["member_active", "approved", "completed"],
  legacy: ["member_active", "approved", "legacy_verified"],
  other: ["member_active", "approved", "completed"],
  staff: ["staff", "approved", "completed"],
  suspended: ["staff", "suspended", "completed"]
};
const requiredColumns = "id,email,role,approval,waiver";
const lookupColumns = "email,first_name,last_name,role,approval,waiver";
const fixtureIds = [
  "tlcStagingFixture.notebook", "tlcStagingFixture.tote", "tlcStagingFixture.hidden"
];
const email = (name) => `${prefix}${name}@example.invalid`;

function client(key) {
  return createClient(supabaseUrl, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch(input, options) {
        const url = new URL(input instanceof Request ? input.url : input);
        assert.ok(url.origin === supabaseUrl, "Supabase request escaped the staging origin");
        return fetch(input, { ...options, redirect: "error" });
      }
    }
  });
}

function passed(result, label) {
  assert.ok(!result.error, `${label} failed`);
  return result.data;
}

function denied(result, label) {
  assert.ok(result.error?.code === "42501", `${label} did not return privilege denial`);
}

function publishable(key) {
  assert.ok(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key), "Expected a Supabase Publishable key");
  return key;
}

function privileged(key) {
  assert.ok(/^sb_secret_[A-Za-z0-9_-]+$/.test(key), "Expected the staging Supabase Secret key");
  return client(key);
}

async function querySanity(query, token) {
  const url = new URL(sanityQueryUrl);
  url.searchParams.set("query", query);
  url.searchParams.set("perspective", "published");
  const response = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    redirect: "error",
    signal: AbortSignal.timeout(15_000)
  });
  assert.ok(response.ok, `Sanity query failed (HTTP ${response.status})`);
  return (await response.json()).result;
}

async function anonymousSanity() {
  const ids = JSON.stringify(fixtureIds);
  const count = await querySanity(`count(*[_id in ${ids}])`);
  assert.ok(count === 0, "Anonymous Sanity fixture count must be zero");
  console.log("PASS: anonymous Sanity fixture count is zero");
}

async function verifyConfig([sanityToken, vercelKey, dashboardKey, vercelSiteUrl]) {
  assert.ok(sanityToken && !/\s/.test(sanityToken), "Expected a staging Sanity Viewer token");
  assert.ok(vercelKey === dashboardKey, "Vercel key differs from the staging dashboard key");
  publishable(vercelKey);
  assert.ok(vercelSiteUrl === siteUrl, "The configured Site URL differs from the expected staging URL");

  const source = await readFile(new URL("../lib/cms.ts", import.meta.url), "utf8");
  const functionSource = source.split("export async function getMemberMenuProducts()")[1];
  const query = functionSource?.match(/query:\s*'([^'\n]+)'/)?.[1];
  assert.ok(query, "Could not extract the application menu query");
  const rows = await querySanity(query, sanityToken);
  assert.ok(Array.isArray(rows) &&
    rows.map(({ title }) => title).sort().join("\n") ===
      ["TLC Staging Fixture — Canvas Tote", "TLC Staging Fixture — Grid Notebook"].join("\n"),
  "The menu query did not return exactly the two published fixtures");

  const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
    headers: { apikey: vercelKey }, redirect: "error", signal: AbortSignal.timeout(15_000)
  });
  assert.ok(response.ok, `Staging Auth settings request failed (HTTP ${response.status})`);
  assert.ok((await response.json()).external?.email === true, "Email provider should be enabled");
  console.log("PASS: exact Vercel key and Site URL comparison, staging Auth, and application Sanity query");
  await anonymousSanity();
}

async function provision([secretKey, password]) {
  const admin = privileged(secretKey);
  assert.ok(password?.length >= 20, "Use a strong disposable fixture password");
  const expectedEmails = new Set(Object.keys(fixtures).map(email));
  let page = 1;
  while (page) {
    const result = passed(await admin.auth.admin.listUsers({ page, perPage: 100 }),
      "Check for existing synthetic accounts");
    assert.ok(!result.users.some((user) => expectedEmails.has(user.email)),
      "A fixture already exists; inspect staging before retrying provisioning");
    page = result.nextPage;
  }
  for (const [name, [role, approval, waiver]] of Object.entries(fixtures)) {
    const { user } = passed(await admin.auth.admin.createUser({
      email: email(name), password, email_confirm: true
    }), `Create confirmed ${name} fixture`);
    assert.ok(user?.id && user.email === email(name) && user.email_confirmed_at,
      `Auth did not return the expected confirmed ${name} fixture`);
    const changed = passed(await admin.from("profiles").update({ role, approval, waiver })
      .eq("id", user.id).eq("email", email(name)).select("id,role").single(),
    `Set profile state for ${name}`);
    assert.ok(changed.id === user.id && changed.role === role, `Unexpected profile for ${name}`);
    console.log(`PASS: provisioned ${name}`);
  }
}

async function signIn(key, password, name) {
  const sessionClient = client(key);
  const { user } = passed(await sessionClient.auth.signInWithPassword({
    email: email(name), password
  }), `Sign in as ${name}`);
  assert.ok(user?.email === email(name), `Unexpected session identity for ${name}`);
  return { sessionClient, user };
}

async function lookup(sessionClient, expected, label) {
  assert.ok(passed(await sessionClient.rpc("can_lookup_members"), label) === expected,
    `${label} returned the wrong result`);
}

async function checkDataApi([key, password]) {
  publishable(key);
  const anonymous = client(key);
  denied(await anonymous.from("profiles").select("id"), "Anonymous profiles read");
  denied(await anonymous.rpc("can_lookup_members"), "Anonymous staff RPC");

  for (const [name, [role, approval, waiver]] of Object.entries(fixtures)) {
    const { sessionClient, user } = await signIn(key, password, name);
    const profile = passed(await sessionClient.from("profiles").select(requiredColumns)
      .eq("id", user.id).single(), `Read own ${name} profile`);
    assert.ok(profile.email === email(name) && profile.role === role &&
      profile.approval === approval && profile.waiver === waiver, `Wrong ${name} profile`);
    await lookup(sessionClient, name === "staff", `${name} staff RPC`);
    const target = name === "other" ? "active" : "other";
    const rows = passed(await sessionClient.from("profiles").select(lookupColumns)
      .eq("email", email(target)), `${name} cross-profile query`);
    assert.ok(rows.length === (name === "staff" ? 1 : 0), `${name} cross-profile boundary failed`);

    if (name === "active") {
      denied(await sessionClient.from("profiles").select("notes").eq("id", user.id), "Read internal notes");
      // Attempt only no-op assignments on this synthetic user's own row.
      for (const [column, value] of Object.entries(profile)) {
        denied(await sessionClient.from("profiles").update({ [column]: value })
          .eq("id", user.id), `Update protected field ${column}`);
      }
      const after = passed(await sessionClient.from("profiles").select(requiredColumns)
        .eq("id", user.id).single(), "Re-read synthetic profile");
      assert.ok(JSON.stringify(after) === JSON.stringify(profile), "Synthetic profile changed");
    }
    console.log(`PASS: ${name} session and Data API checks`);
  }
}

async function verifyRevocation([key, password, secretKey]) {
  publishable(key);
  const { sessionClient, user } = await signIn(key, password, "staff");
  await lookup(sessionClient, true, "Initial staff access");
  const before = passed(await sessionClient.from("profiles").select(lookupColumns)
    .eq("email", email("other")), "Initial staff lookup");
  assert.ok(before.length === 1, "Initial cross-profile lookup failed");
  const beforeSession = passed(await sessionClient.auth.getSession(), "Initial session").session;
  assert.ok(beforeSession?.access_token, "Expected a staff access token");
  const demoted = passed(await privileged(secretKey).from("profiles")
    .update({ role: "member_active" }).eq("id", user.id).eq("email", email("staff"))
    .eq("role", "staff").select("id,role").single(), "Demote synthetic staff fixture");
  assert.ok(demoted.id === user.id && demoted.role === "member_active", "Demotion did not apply");
  await lookup(sessionClient, false, "Revoked staff RPC");
  const rows = passed(await sessionClient.from("profiles").select(lookupColumns)
    .eq("email", email("other")), "Revoked staff lookup");
  assert.ok(rows.length === 0, "Demoted staff retained cross-profile access");
  const afterSession = passed(await sessionClient.auth.getSession(), "Post-demotion session").session;
  assert.ok(afterSession?.access_token === beforeSession.access_token,
    "The access token changed during the revocation test");
  console.log("PASS: old staff session lost lookup access; synthetic fixture remains demoted");
}

const modes = {
  anonymous: { count: 0, run: anonymousSanity },
  verify: { count: 4, run: verifyConfig },
  provision: { count: 2, run: provision },
  data: { count: 2, run: checkDataApi },
  demote: { count: 3, run: verifyRevocation }
};

try {
  const mode = modes[process.argv[2]];
  assert.ok(mode && process.argv.length === 3, "Choose anonymous, verify, provision, data, or demote");
  const input = [];
  if (mode.count) {
    assert.ok(!process.stdin.isTTY, "Supply credentials through a private stdin pipe");
    let text = "";
    for await (const chunk of process.stdin) text += chunk;
    input.push(...text.replace(/\r?\n$/, "").split("\n"));
  }
  assert.ok(input.length === mode.count && input.every(Boolean), "Wrong number of private inputs");
  await mode.run(input);
} catch (error) {
  console.error(error?.code === "ERR_ASSERTION" ? error.message : "Staging operation failed; inspect staging service logs.");
  process.exitCode = 1;
}
