import assert from "node:assert/strict";
import test from "node:test";
import { sanityProbe } from "./sanity-privacy.mjs";

const stub = (value, status = 200) => async () => Response.json(value, { status });

test("private Sanity requires a structured authorization denial", async () => {
  for (const status of [401, 403]) {
    const deny = stub({ error: { description: "Insufficient permissions" } }, status);
    assert.equal((await sanityProbe(deny, "query")).outcome, "authorization_denied");
    assert.equal((await sanityProbe(deny, "doc", "fixture-token")).outcome,
      status === 401 ? "invalid_credentials" : "viewer_permission_denied");
  }
  assert.equal((await sanityProbe(stub({}, 403), "doc")).outcome, "provider_failure");
});

test("Sanity distinguishes successful access, provider errors and transport failures", async () => {
  assert.deepEqual(await sanityProbe(stub({ result: [] }), "query"), { outcome: "success", ids: [] });
  assert.deepEqual(await sanityProbe(stub({ documents: [{ _id: "fixture.id" }] }), "doc", "fixture-token"),
    { outcome: "success", ids: ["fixture.id"] });
  for (const status of [302, 404, 429, 500]) {
    assert.equal((await sanityProbe(stub({}, status), "query")).outcome, "provider_failure");
  }
  assert.equal((await sanityProbe(async () => { throw new Error("timeout"); }, "query")).outcome, "network_failure");
  assert.equal((await sanityProbe(stub({ error: "bad response" }), "query")).outcome, "provider_failure");
  assert.equal((await sanityProbe(stub({}), "query", "")).outcome, "invalid_credentials");
});
