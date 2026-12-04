import assert from "node:assert/strict";
import test from "node:test";
import { resolveSanityConfig } from "../sanity/env.ts";
import { readSanityContent } from "../sanity/lib/read-content.ts";
import { membershipRoleLabel, waiverStatusLabel } from "../lib/membership-labels.ts";

const staging = { projectId: "rlq7se1n", dataset: "staging" };
const production = { projectId: "6oertjtu", dataset: "production" };
const stagingDeployment = {
  vercelEnvironment: "production",
  deploymentHost: "tlc-website-preview-q38nzoy2k-tlcsf-s-projects.vercel.app",
  productionHost: "tlc-website-preview.vercel.app",
  siteUrl: "https://tlc-website-preview.vercel.app"
};

test("require explicit valid Sanity settings", async () => {
  for (const input of [{}, { projectId: staging.projectId }, { dataset: staging.dataset }]) {
    assert.deepEqual(resolveSanityConfig(input), { ok: false, reason: "missing_configuration" });
  }
  for (const input of [{ ...staging, projectId: " rlq7se1n" }, { ...staging, dataset: "staging/production" }]) {
    const reason = [];
    assert.deepEqual(await readSanityContent(resolveSanityConfig(input), "synthetic-viewer",
      () => assert.fail("Invalid configuration must not call Sanity"), (value) => reason.push(value)), { ok: false });
    assert.deepEqual(reason, ["invalid_configuration"]);
  }
});

test("reject production settings on staging, even when the Vercel environment is named Production", () => {
  assert.deepEqual(resolveSanityConfig({ ...staging, ...stagingDeployment }), { ok: true, config: staging });
  for (const input of [
    { ...production, ...stagingDeployment },
    { ...production, ...stagingDeployment, siteUrl: "https://thelivingchurchsf.com" },
    { ...staging, dataset: "production", ...stagingDeployment },
    production,
    { ...production, vercelEnvironment: "preview", deploymentHost: "tlc-website.vercel.app" }
  ]) {
    assert.deepEqual(resolveSanityConfig(input), { ok: false, reason: "environment_mismatch" });
  }
  assert.deepEqual(resolveSanityConfig({
    ...production,
    vercelEnvironment: "production",
    deploymentHost: "tlc-website-2l4567fwd-tlcsf-s-projects.vercel.app",
    productionHost: "thelivingchurchsf.com"
  }), { ok: true, config: production });
});

test("distinguish successful empty catalog from a failed request without leaking provider errors", async () => {
  const codes = [];
  const config = resolveSanityConfig(staging);
  assert.deepEqual(await readSanityContent(config, "synthetic-viewer", async () => [], (code) => codes.push(code)), { ok: true, data: [] });
  assert.deepEqual(await readSanityContent(config, "synthetic-viewer", async () => {
    throw new Error("synthetic private request diagnostic");
  }, (code) => codes.push(code)), { ok: false });
  assert.deepEqual(codes, ["request_failed"]);
});

test("missing or malformed Viewer token cannot turn a protected catalog into an empty result", async () => {
  const config = resolveSanityConfig(staging);
  const reasons = [];
  for (const token of [undefined, " synthetic-viewer"]) {
    assert.deepEqual(await readSanityContent(config, token,
      () => assert.fail("Anonymous or malformed requests must not reach Sanity"),
      (reason) => reasons.push(reason)), { ok: false });
  }
  assert.deepEqual(reasons, ["missing_read_token", "invalid_read_token"]);
});

test("display readable role and waiver states with a safe unknown-state fallback", () => {
  assert.equal(membershipRoleLabel("member_pending"), "Pending member");
  assert.equal(membershipRoleLabel("member_active"), "Active member");
  assert.equal(membershipRoleLabel("staff"), "Staff");
  assert.equal(membershipRoleLabel("admin"), "Administrator");
  assert.equal(waiverStatusLabel("legacy_verified"), "Existing waiver recognized");
  assert.equal(waiverStatusLabel("manual_review"), "Under review");
  assert.equal(waiverStatusLabel("constructor"), "Status unavailable");
});
