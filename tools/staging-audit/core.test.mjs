import test from "node:test";
import assert from "node:assert/strict";
import { email, findings, isStagingDestination, validGenerated } from "./core.mjs";

test("protect the deployment URL and browser host allowlist", () => {
  assert.ok(validGenerated(new URL("https://tlc-website-preview-q38nzoy2k-tlcsf-s-projects.vercel.app")));
  assert.ok(!validGenerated(new URL("https://tlc-website-2l4567fwd-tlcsf-s-projects.vercel.app")));
  assert.ok(!isStagingDestination("https://thelivingchurchsf.com/"));
  assert.ok(!isStagingDestination("https://aqjtkfailcpopclublje.supabase.co.example.org/"));
  assert.ok(isStagingDestination("https://aqjtkfailcpopclublje.supabase.co/auth/v1/user"));
  assert.ok(isStagingDestination("https://cdn.sanity.io/images/rlq7se1n/staging/image.jpg"));
  assert.ok(!isStagingDestination("https://cdn.sanity.io/images/rlq7se1n/production/image.jpg"));
  assert.ok(!isStagingDestination("https://cdn.sanity.io/images/production-project/staging/image.jpg"));
});

test("apply distinct guest, member and staff payload rules", () => {
  assert.deepEqual(findings("Member Login", null), []);
  assert.deepEqual(findings("Grid Notebook", null), ["catalog in denied response"]);
  assert.deepEqual(findings("Grid Notebook", "legacy", { catalog: true }), []);
  assert.deepEqual(findings("Hidden Bookmark", "legacy", { catalog: true }), ["internal field, secret variable, or hidden fixture"]);
  assert.deepEqual(findings(email("other"), "legacy"), ["other synthetic identity in response"]);
  assert.deepEqual(findings(email("other"), "staff", { staffLookup: true }), []);
  assert.deepEqual(findings("Member Search", "active"), ["staff lookup in restricted response"]);
  assert.deepEqual(findings("Member Search", "staff"), []);
  assert.deepEqual(findings(email("other"), "staff"), ["other synthetic identity in response"]);
  assert.deepEqual(findings("sb_secret_" + "x".repeat(30), null), ["private credential-shaped value"]);
});

test("accept only Chrome's local profile debugging endpoint format", async () => {
  const { loopbackEndpoint } = await import("./attended-chrome.mjs");
  assert.equal(loopbackEndpoint("9222\n/devtools/browser/abc-123\n"),
    "ws://127.0.0.1:9222/devtools/browser/abc-123");
  assert.throws(() => loopbackEndpoint("9222\nws://example.com/devtools/browser/abc"));
  assert.throws(() => loopbackEndpoint("70000\n/devtools/browser/abc"));
});
